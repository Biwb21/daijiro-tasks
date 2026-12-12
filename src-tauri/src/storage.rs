use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Manager};

use crate::error::AppError;
use crate::models::{AppConfig, Store};

pub struct AppRuntimeState {
    pub config: Mutex<AppConfig>,
    pub store: Mutex<Store>,
}

impl AppRuntimeState {
    pub fn new(config: AppConfig, store: Store) -> Self {
        Self {
            config: Mutex::new(config),
            store: Mutex::new(store),
        }
    }
}

fn app_data_root(app: &AppHandle) -> Result<PathBuf, AppError> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| AppError::Storage(format!("Não foi possível localizar app_data_dir: {e}")))?;
    fs::create_dir_all(&dir)
        .map_err(|e| AppError::Storage(format!("Falha ao criar diretório de dados: {e}")))?;
    Ok(dir)
}

fn config_path(app: &AppHandle) -> Result<PathBuf, AppError> {
    Ok(app_data_root(app)?.join("config.json"))
}

fn store_path(app: &AppHandle) -> Result<PathBuf, AppError> {
    Ok(app_data_root(app)?.join("store.json"))
}

fn write_atomic(path: &Path, content: &[u8]) -> Result<(), AppError> {
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, content)
        .map_err(|e| AppError::Storage(format!("Falha ao gravar arquivo temporário: {e}")))?;
    fs::rename(&tmp_path, path)
        .map_err(|e| AppError::Storage(format!("Falha ao salvar arquivo: {e}")))?;
    Ok(())
}

pub fn load_config(app: &AppHandle) -> Result<AppConfig, AppError> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(AppConfig::default());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| AppError::Storage(format!("Falha ao ler config.json: {e}")))?;
    serde_json::from_str(&raw)
        .map_err(|e| AppError::Storage(format!("config.json está corrompido: {e}")))
}

pub fn save_config(app: &AppHandle, config: &AppConfig) -> Result<(), AppError> {
    let path = config_path(app)?;
    let bytes = serde_json::to_vec_pretty(config)
        .map_err(|e| AppError::Storage(format!("Falha ao serializar config.json: {e}")))?;
    write_atomic(&path, &bytes)?;
    if let Some(rt) = app.try_state::<AppRuntimeState>() {
        if let Ok(mut guard) = rt.config.lock() {
            *guard = config.clone();
        }
    }
    Ok(())
}

pub fn load_store(app: &AppHandle) -> Result<Store, AppError> {
    let path = store_path(app)?;
    if !path.exists() {
        return Ok(Store::default());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| AppError::Storage(format!("Falha ao ler store.json: {e}")))?;
    let mut store: Store = serde_json::from_str(&raw)
        .map_err(|e| AppError::Storage(format!("store.json está corrompido: {e}")))?;
    store.normalize_statuses();
    Ok(store)
}

pub fn save_store(app: &AppHandle, store: &Store) -> Result<(), AppError> {
    let path = store_path(app)?;
    let bytes = serde_json::to_vec_pretty(store)
        .map_err(|e| AppError::Storage(format!("Falha ao serializar store.json: {e}")))?;
    write_atomic(&path, &bytes)?;
    if let Some(rt) = app.try_state::<AppRuntimeState>() {
        if let Ok(mut guard) = rt.store.lock() {
            *guard = store.clone();
        }
    }
    Ok(())
}

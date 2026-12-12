use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use notify::{Event, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::error::AppError;

const SYNC_DIR_NAME: &str = "daijiro";
const SYNC_FILE_NAME: &str = "blue_pages_sync.json";

fn default_version() -> u32 {
    1
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BluePagesBook {
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub current_page: u32,
    #[serde(default)]
    pub total_pages: u32,
    #[serde(default)]
    pub percent: f64,
    #[serde(default)]
    pub pages_read_today: u32,
    #[serde(default)]
    pub last_read_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BluePagesSync {
    #[serde(default = "default_version")]
    pub version: u32,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub books: HashMap<String, BluePagesBook>,
}

impl Default for BluePagesSync {
    fn default() -> Self {
        Self {
            version: 1,
            updated_at: None,
            books: HashMap::new(),
        }
    }
}

pub fn sync_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|dir| dir.join(SYNC_DIR_NAME))
}

pub fn sync_file_path() -> Option<PathBuf> {
    sync_dir().map(|dir| dir.join(SYNC_FILE_NAME))
}

pub fn parse_sync_json(raw: &str) -> Option<BluePagesSync> {
    serde_json::from_str::<BluePagesSync>(raw).ok()
}

fn read_sync_file_strict() -> Option<BluePagesSync> {
    let path = sync_file_path()?;
    if !path.exists() {
        return None;
    }
    let raw = fs::read_to_string(&path).ok()?;
    parse_sync_json(&raw)
}

pub fn read_sync_file() -> BluePagesSync {
    read_sync_file_strict().unwrap_or_default()
}

fn event_touches_sync_file(paths: &[PathBuf]) -> bool {
    paths.iter().any(|p| {
        p.file_name()
            .and_then(|n| n.to_str())
            .map(|name| name == SYNC_FILE_NAME)
            .unwrap_or(false)
    })
}

pub fn spawn_watcher(app: AppHandle) {
    let Some(dir) = sync_dir() else {
        eprintln!("[blue-pages] data_local_dir indisponível; watcher não iniciado.");
        return;
    };

    if let Err(err) = fs::create_dir_all(&dir) {
        eprintln!("[blue-pages] Não foi possível preparar diretório {}: {err}", dir.display());
        return;
    }

    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel::<notify::Result<Event>>();
        let mut watcher = match notify::recommended_watcher(move |res| {
            let _ = tx.send(res);
        }) {
            Ok(w) => w,
            Err(err) => {
                eprintln!("[blue-pages] Falha ao criar file watcher: {err}");
                return;
            }
        };

        if let Err(err) = watcher.watch(&dir, RecursiveMode::NonRecursive) {
            eprintln!("[blue-pages] Falha ao observar {}: {err}", dir.display());
            return;
        }

        loop {
            let first = match rx.recv() {
                Ok(ev) => ev,
                Err(_) => break,
            };

            let mut relevant = matches!(&first, Ok(ev) if event_touches_sync_file(&ev.paths));

            // Pequena janela de debounce para absorver sequência .tmp -> rename
            std::thread::sleep(Duration::from_millis(60));
            while let Ok(next_ev) = rx.try_recv() {
                if matches!(&next_ev, Ok(ev) if event_touches_sync_file(&ev.paths)) {
                    relevant = true;
                }
            }

            if !relevant {
                continue;
            }

            if let Some(payload) = read_sync_file_strict() {
                let _ = app.emit("blue-pages-sync", payload);
            } else if !Path::new(&dir).join(SYNC_FILE_NAME).exists() {
                let _ = app.emit("blue-pages-sync", BluePagesSync::default());
            }
        }
    });
}

#[tauri::command]
pub fn get_reading_progress() -> BluePagesSync {
    read_sync_file()
}

#[tauri::command]
pub fn open_in_blue_pages(
    file_path: String,
    page: Option<u32>,
    custom_binary: Option<String>,
) -> Result<(), AppError> {
    let clean_file = file_path.trim().to_string();
    if clean_file.is_empty() {
        return Err(AppError::Validation(
            "Nenhum caminho de livro vinculado a esta tarefa.".to_string(),
        ));
    }

    let bin = custom_binary
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "blue-pages".to_string());

    let mut cmd = Command::new(&bin);
    cmd.arg("--file").arg(&clean_file);
    if let Some(p) = page.filter(|p| *p > 0) {
        cmd.arg("--page").arg(p.to_string());
    }

    cmd.stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .env_remove("LD_LIBRARY_PATH")
        .env_remove("LD_PRELOAD")
        .env_remove("QT_PLUGIN_PATH")
        .env_remove("GTK_PATH");

    cmd.spawn().map_err(|err| {
        if err.kind() == std::io::ErrorKind::NotFound {
            AppError::Validation(format!(
                "Executável '{bin}' não encontrado. Instale o Blue Pages no $PATH ou informe o caminho nas Configurações."
            ))
        } else {
            AppError::Storage(format!("Não foi possível abrir o Blue Pages ({bin}): {err}"))
        }
    })?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_blue_pages_sync_contract_and_handles_invalid_json() {
        let raw = r#"{
          "version": 1,
          "updated_at": "2026-12-12T15:00:00Z",
          "books": {
            "/caminho/absoluto/do/livro.epub": {
              "title": "Título do Livro",
              "current_page": 42,
              "total_pages": 250,
              "percent": 16.8,
              "pages_read_today": 12,
              "last_read_date": "2026-12-12"
            }
          }
        }"#;

        let parsed = parse_sync_json(raw).expect("valid contract must parse");
        assert_eq!(parsed.version, 1);
        let book = parsed
            .books
            .get("/caminho/absoluto/do/livro.epub")
            .expect("book entry must exist");
        assert_eq!(book.title, "Título do Livro");
        assert_eq!(book.current_page, 42);
        assert_eq!(book.total_pages, 250);
        assert!((book.percent - 16.8).abs() < 1e-6);
        assert_eq!(book.pages_read_today, 12);
        assert_eq!(book.last_read_date, "2026-12-12");

        assert!(parse_sync_json("{invalid json").is_none());
    }

    #[test]
    fn filters_sync_filename_across_atomic_rename_paths() {
        assert!(event_touches_sync_file(&[
            PathBuf::from("/home/u/.local/share/daijiro/blue_pages_sync.json.tmp"),
            PathBuf::from("/home/u/.local/share/daijiro/blue_pages_sync.json"),
        ]));
        assert!(!event_touches_sync_file(&[PathBuf::from(
            "/home/u/.local/share/daijiro/other.json"
        )]));
    }
}

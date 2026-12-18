use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex};
use std::time::Duration;

use notify::{Event, EventKind, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::error::AppError;

const SYNC_DIR_NAME: &str = "daijiro";
const SYNC_FILE_NAME: &str = "daijiro_ink_sync.json";

static INK_SYNC_LOCK: Mutex<()> = Mutex::new(());

fn default_status() -> String {
    "pending".to_string()
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct InkSyncTask {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub source_note: Option<String>,
    #[serde(default)]
    pub source_path: Option<String>,
    #[serde(default)]
    pub created_at: Option<serde_json::Value>,
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(flatten)]
    pub extra: HashMap<String, serde_json::Value>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DaijiroInkSync {
    #[serde(default)]
    pub version: Option<serde_json::Value>,
    #[serde(default)]
    pub updated_at: Option<serde_json::Value>,
    #[serde(default, alias = "items")]
    pub tasks: Vec<InkSyncTask>,
    #[serde(flatten)]
    pub extra: HashMap<String, serde_json::Value>,
}

pub fn sync_dir() -> Option<PathBuf> {
    dirs::data_local_dir().map(|dir| dir.join(SYNC_DIR_NAME))
}

pub fn sync_file_path() -> Option<PathBuf> {
    sync_dir().map(|dir| dir.join(SYNC_FILE_NAME))
}

pub fn parse_sync_json(raw: &str) -> Option<DaijiroInkSync> {
    let clean = raw.trim_start_matches('\u{feff}').trim();
    if clean.is_empty() {
        return Some(DaijiroInkSync::default());
    }
    match serde_json::from_str::<DaijiroInkSync>(clean) {
        Ok(sync) => Some(sync),
        Err(obj_err) => match serde_json::from_str::<Vec<InkSyncTask>>(clean) {
            Ok(tasks) => Some(DaijiroInkSync {
                tasks,
                ..Default::default()
            }),
            Err(arr_err) => {
                eprintln!(
                    "[daijiro-ink] Erro ao fazer parse de daijiro_ink_sync.json: {obj_err} | fallback array: {arr_err}"
                );
                None
            }
        },
    }
}

fn extract_pending(sync: DaijiroInkSync) -> Vec<InkSyncTask> {
    sync.tasks
        .into_iter()
        .filter(|t| {
            t.status.trim().eq_ignore_ascii_case("pending")
                && !t.id.trim().is_empty()
                && !t.text.trim().is_empty()
        })
        .collect()
}

fn read_pending_from_path(path: &Path) -> Option<Vec<InkSyncTask>> {
    if !path.exists() {
        return None;
    }
    let raw = match fs::read_to_string(path) {
        Ok(content) => content,
        Err(err) => {
            eprintln!("[daijiro-ink] Erro ao ler {}: {err}", path.display());
            return None;
        }
    };
    let parsed = parse_sync_json(&raw)?;
    Some(extract_pending(parsed))
}

pub fn read_pending_tasks() -> Vec<InkSyncTask> {
    let Some(path) = sync_file_path() else {
        return Vec::new();
    };
    read_pending_from_path(&path).unwrap_or_default()
}

fn update_array_status(items: &mut [serde_json::Value], id_set: &HashSet<&str>) -> usize {
    let mut updated = 0usize;
    for item in items.iter_mut() {
        let Some(obj) = item.as_object_mut() else {
            continue;
        };
        let Some(id_val) = obj.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        if !id_set.contains(id_val) {
            continue;
        }
        let already_imported = obj
            .get("status")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().eq_ignore_ascii_case("imported"))
            .unwrap_or(false);
        if !already_imported {
            obj.insert(
                "status".to_string(),
                serde_json::Value::String("imported".to_string()),
            );
            updated += 1;
        }
    }
    updated
}

pub fn mark_imported_in_path(path: &Path, ids: &[String]) -> Result<usize, AppError> {
    if ids.is_empty() || !path.exists() {
        return Ok(0);
    }

    let _guard = INK_SYNC_LOCK
        .lock()
        .map_err(|_| AppError::Storage("Falha ao travar sincronização do Daijiro Ink.".into()))?;

    if !path.exists() {
        return Ok(0);
    }

    let raw = fs::read_to_string(path)
        .map_err(|e| AppError::Storage(format!("Falha ao ler daijiro_ink_sync.json: {e}")))?;
    let mut root: serde_json::Value = serde_json::from_str(&raw).map_err(|e| {
        AppError::Storage(format!("daijiro_ink_sync.json está corrompido: {e}"))
    })?;

    let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
    let updated = if let Some(arr) = root.as_array_mut() {
        update_array_status(arr, &id_set)
    } else if let Some(obj) = root.as_object_mut() {
        let mut count = 0usize;
        if let Some(arr) = obj.get_mut("tasks").and_then(|v| v.as_array_mut()) {
            count += update_array_status(arr, &id_set);
        } else if let Some(arr) = obj.get_mut("items").and_then(|v| v.as_array_mut()) {
            count += update_array_status(arr, &id_set);
        }
        if count > 0 {
            obj.insert(
                "updated_at".to_string(),
                serde_json::Value::String(chrono::Utc::now().to_rfc3339()),
            );
        }
        count
    } else {
        0
    };

    if updated > 0 {
        let bytes = serde_json::to_vec_pretty(&root).map_err(|e| {
            AppError::Storage(format!("Falha ao serializar daijiro_ink_sync.json: {e}"))
        })?;
        let tmp_path = path.with_extension("json.tmp");
        fs::write(&tmp_path, &bytes).map_err(|e| {
            AppError::Storage(format!(
                "Falha ao gravar arquivo temporário do Daijiro Ink: {e}"
            ))
        })?;
        fs::rename(&tmp_path, path).map_err(|e| {
            AppError::Storage(format!("Falha ao atualizar daijiro_ink_sync.json: {e}"))
        })?;
    }

    Ok(updated)
}

fn event_touches_sync_file(paths: &[PathBuf]) -> bool {
    paths.iter().any(|p| {
        p.file_name()
            .and_then(|n| n.to_str())
            .map(|name| name == SYNC_FILE_NAME || name.starts_with("daijiro_ink_sync."))
            .unwrap_or(false)
    })
}

fn is_relevant_event(ev: &Event) -> bool {
    let kind_ok = matches!(
        ev.kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Any | EventKind::Other
    );
    kind_ok && event_touches_sync_file(&ev.paths)
}

pub fn spawn_watcher(app: AppHandle) {
    let Some(dir) = sync_dir() else {
        eprintln!("[daijiro-ink] data_local_dir indisponível; watcher não iniciado.");
        return;
    };

    if let Err(err) = fs::create_dir_all(&dir) {
        eprintln!(
            "[daijiro-ink] Não foi possível preparar diretório {}: {err}",
            dir.display()
        );
        return;
    }

    std::thread::spawn(move || {
        let (tx, rx) = mpsc::channel::<notify::Result<Event>>();
        let mut watcher = match notify::recommended_watcher(move |res| {
            let _ = tx.send(res);
        }) {
            Ok(w) => w,
            Err(err) => {
                eprintln!("[daijiro-ink] Falha ao criar file watcher: {err}");
                return;
            }
        };

        if let Err(err) = watcher.watch(&dir, RecursiveMode::NonRecursive) {
            eprintln!("[daijiro-ink] Falha ao observar {}: {err}", dir.display());
            return;
        }

        let target_path = dir.join(SYNC_FILE_NAME);
        loop {
            let first = match rx.recv() {
                Ok(ev) => ev,
                Err(_) => break,
            };

            let mut relevant = matches!(&first, Ok(ev) if is_relevant_event(ev));

            // Janela de debounce para absorver sequência .tmp -> rename
            std::thread::sleep(Duration::from_millis(80));
            while let Ok(next_ev) = rx.try_recv() {
                if matches!(&next_ev, Ok(ev) if is_relevant_event(ev)) {
                    relevant = true;
                }
            }

            if !relevant {
                continue;
            }

            if let Some(payload) = read_pending_from_path(&target_path) {
                let _ = app.emit("daijiro-ink-sync", payload);
            } else if !Path::new(&target_path).exists() {
                let _ = app.emit("daijiro-ink-sync", Vec::<InkSyncTask>::new());
            }
        }
    });
}

#[tauri::command]
pub fn get_pending_ink_tasks() -> Vec<InkSyncTask> {
    read_pending_tasks()
}

#[tauri::command]
pub fn mark_ink_tasks_imported(ids: Vec<String>) -> Result<usize, AppError> {
    let Some(path) = sync_file_path() else {
        return Ok(0);
    };
    mark_imported_in_path(&path, &ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_ink_sync_contract_and_handles_aliases_and_invalid_json() {
        let raw = r#"{
          "version": 1,
          "updated_at": "2026-12-17T18:00:00Z",
          "tasks": [
            {
              "id": "ink-1",
              "text": "Modificar o daijiro ink",
              "source_note": "Dia 17 de Dezembro de 2026",
              "source_path": "/home/user/Dia 17 de Dezembro de 2026.md",
              "created_at": "1797546794",
              "status": "pending"
            },
            {
              "id": "ink-num",
              "text": "Com timestamp numérico",
              "created_at": 1797546794,
              "status": "pending"
            },
            {
              "id": "ink-2",
              "text": "Já importada",
              "status": "imported"
            }
          ]
        }"#;

        let parsed = parse_sync_json(raw).expect("valid ink contract must parse");
        assert_eq!(parsed.tasks.len(), 3);
        let pending = extract_pending(parsed);
        assert_eq!(pending.len(), 2);
        assert_eq!(pending[0].id, "ink-1");
        assert_eq!(
            pending[0].source_note.as_deref(),
            Some("Dia 17 de Dezembro de 2026")
        );
        assert_eq!(
            pending[0].source_path.as_deref(),
            Some("/home/user/Dia 17 de Dezembro de 2026.md")
        );
        assert_eq!(pending[1].id, "ink-num");

        let alias_raw = r#"{"items":[{"id":"ink-3","text":"Comprar café","status":"pending"}]}"#;
        let alias_parsed = parse_sync_json(alias_raw).expect("items alias must parse");
        assert_eq!(extract_pending(alias_parsed).len(), 1);

        assert!(parse_sync_json("{invalid json").is_none());
    }

    #[test]
    fn filters_ink_sync_filename_across_atomic_rename_paths() {
        use notify::event::{AccessKind, CreateKind, DataChange, ModifyKind, RenameMode};

        let create_ev = Event {
            kind: EventKind::Create(CreateKind::File),
            paths: vec![PathBuf::from("/home/u/.local/share/daijiro/daijiro_ink_sync.json")],
            attrs: Default::default(),
        };
        let modify_ev = Event {
            kind: EventKind::Modify(ModifyKind::Data(DataChange::Any)),
            paths: vec![PathBuf::from("/home/u/.local/share/daijiro/daijiro_ink_sync.json")],
            attrs: Default::default(),
        };
        let rename_ev = Event {
            kind: EventKind::Modify(ModifyKind::Name(RenameMode::To)),
            paths: vec![PathBuf::from("/home/u/.local/share/daijiro/daijiro_ink_sync.json.tmp")],
            attrs: Default::default(),
        };
        let access_ev = Event {
            kind: EventKind::Access(AccessKind::Read),
            paths: vec![PathBuf::from("/home/u/.local/share/daijiro/daijiro_ink_sync.json")],
            attrs: Default::default(),
        };
        assert!(is_relevant_event(&create_ev));
        assert!(is_relevant_event(&modify_ev));
        assert!(is_relevant_event(&rename_ev));
        assert!(!is_relevant_event(&access_ev));
        assert!(!event_touches_sync_file(&[PathBuf::from(
            "/home/u/.local/share/daijiro/blue_pages_sync.json"
        )]));
    }

    #[test]
    fn marks_only_requested_ids_as_imported_atomically_preserving_extra_fields() {
        let dir = std::env::temp_dir().join(format!(
            "daijiro-ink-test-{}",
            uuid::Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join(SYNC_FILE_NAME);
        let initial = r#"{
  "version": 1,
  "vault_name": "Meu Caderno",
  "tasks": [
    {
      "id": "t-1",
      "text": "Estudar Rust hoje #dev p1",
      "source_note": "Inbox.md",
      "status": "pending",
      "line": 12
    },
    {
      "id": "t-2",
      "text": "Fazer café amanhã",
      "status": "pending"
    }
  ]
}"#;
        fs::write(&file, initial).unwrap();

        let count = mark_imported_in_path(&file, &["t-1".to_string()]).unwrap();
        assert_eq!(count, 1);

        let updated_raw = fs::read_to_string(&file).unwrap();
        let val: serde_json::Value = serde_json::from_str(&updated_raw).unwrap();
        assert_eq!(val["vault_name"], "Meu Caderno");
        assert_eq!(val["tasks"][0]["status"], "imported");
        assert_eq!(val["tasks"][0]["line"], 12);
        assert_eq!(val["tasks"][1]["status"], "pending");

        let pending_after = read_pending_from_path(&file).unwrap();
        assert_eq!(pending_after.len(), 1);
        assert_eq!(pending_after[0].id, "t-2");

        let _ = fs::remove_dir_all(&dir);
    }
}

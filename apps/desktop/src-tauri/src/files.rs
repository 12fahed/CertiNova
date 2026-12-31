//! Where exports and backups go: a file picked in the save dialog, written as a stream, or a
//! folder picked in the folder dialog, one new file per certificate. The page only ever names
//! a file inside a folder the person picked; it cannot reach other paths.

use crate::error::{CommandError, CommandResult};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{File, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use tauri::ipc::{InvokeBody, Request};
use tauri_plugin_dialog::DialogExt;

struct PendingFile {
    target: PathBuf,
    part: PathBuf,
    file: File,
}

struct Folder {
    path: PathBuf,
    /// Files this export created, the only ones `folder_abort` may remove.
    created: Vec<PathBuf>,
}

#[derive(Default)]
pub struct Outputs {
    next: AtomicU32,
    files: Mutex<HashMap<u32, PendingFile>>,
    folders: Mutex<HashMap<u32, Folder>>,
}

#[derive(Debug, Deserialize)]
pub struct Filter {
    name: String,
    extensions: Vec<String>,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Picked {
    id: u32,
    /// What to show: the file name, or the folder's path.
    name: String,
}

impl Outputs {
    fn id(&self) -> u32 {
        self.next.fetch_add(1, Ordering::Relaxed) + 1
    }

    /// Starts a file at `target`. The bytes go to a hidden part file next to it, renamed over
    /// the target when finished, so an aborted export leaves nothing behind.
    pub fn begin_file(&self, target: PathBuf) -> CommandResult<Picked> {
        let name = file_name(&target)?;
        let part = target.with_file_name(format!(".{name}.part"));
        let file = File::create(&part)?;
        let id = self.id();
        lock(&self.files).insert(id, PendingFile { target, part, file });
        Ok(Picked { id, name })
    }

    pub fn write_file(&self, id: u32, bytes: &[u8]) -> CommandResult<()> {
        let mut files = lock(&self.files);
        let pending = files.get_mut(&id).ok_or_else(unknown)?;
        pending.file.write_all(bytes)?;
        Ok(())
    }

    pub fn finish_file(&self, id: u32) -> CommandResult<()> {
        let pending = lock(&self.files).remove(&id).ok_or_else(unknown)?;
        let result = pending
            .file
            .sync_all()
            .and_then(|()| std::fs::rename(&pending.part, &pending.target));
        if result.is_err() {
            let _ = std::fs::remove_file(&pending.part);
        }
        Ok(result?)
    }

    pub fn abort_file(&self, id: u32) {
        if let Some(pending) = lock(&self.files).remove(&id) {
            drop(pending.file);
            let _ = std::fs::remove_file(&pending.part);
        }
    }

    pub fn begin_folder(&self, path: PathBuf) -> Picked {
        let id = self.id();
        let name = path.display().to_string();
        lock(&self.folders).insert(
            id,
            Folder {
                path,
                created: Vec::new(),
            },
        );
        Picked { id, name }
    }

    /// Creates `name` in the folder. False when a file of that name is already there: it is
    /// never replaced, the caller picks another name.
    pub fn write_new(&self, id: u32, name: &str, bytes: &[u8]) -> CommandResult<bool> {
        check_name(name)?;
        let path = {
            let folders = lock(&self.folders);
            folders.get(&id).ok_or_else(unknown)?.path.join(name)
        };
        let mut file = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => file,
            Err(error) if error.kind() == ErrorKind::AlreadyExists => return Ok(false),
            Err(error) => return Err(error.into()),
        };
        if let Err(error) = file.write_all(bytes) {
            drop(file);
            let _ = std::fs::remove_file(&path);
            return Err(error.into());
        }
        if let Some(folder) = lock(&self.folders).get_mut(&id) {
            folder.created.push(path);
        }
        Ok(true)
    }

    pub fn finish_folder(&self, id: u32) {
        lock(&self.folders).remove(&id);
    }

    /// Removes the files this export wrote; other files in the folder stay.
    pub fn abort_folder(&self, id: u32) {
        if let Some(folder) = lock(&self.folders).remove(&id) {
            for path in folder.created {
                let _ = std::fs::remove_file(path);
            }
        }
    }
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn unknown() -> CommandError {
    CommandError::invalid("This output is closed")
}

fn file_name(path: &Path) -> CommandResult<String> {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| CommandError::invalid("The path has no file name"))
}

/// One plain file name: no folders, no `..`, nothing a file system refuses.
fn check_name(name: &str) -> CommandResult<()> {
    let mut components = Path::new(name).components();
    let plain =
        matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none();
    if !plain || name.contains(['/', '\\', '\0']) || name.len() > 255 {
        return Err(CommandError::invalid(format!("Not a file name: {name}")));
    }
    Ok(())
}

/// Splits `[u32 id][rest]`, the body of the write commands.
fn id_and_rest(bytes: &[u8]) -> CommandResult<(u32, &[u8])> {
    if bytes.len() < 4 {
        return Err(CommandError::invalid("Truncated request"));
    }
    let id = u32::from_le_bytes(bytes[..4].try_into().expect("four bytes"));
    Ok((id, &bytes[4..]))
}

/// Splits `[u32 name length][name][bytes]`.
fn name_and_bytes(bytes: &[u8]) -> CommandResult<(&str, &[u8])> {
    let (length, rest) = id_and_rest(bytes)?;
    let length = length as usize;
    if rest.len() < length {
        return Err(CommandError::invalid("Truncated request"));
    }
    let name = std::str::from_utf8(&rest[..length])
        .map_err(|_| CommandError::invalid("The file name is not UTF-8"))?;
    Ok((name, &rest[length..]))
}

fn raw_body<'a>(request: &'a Request<'_>) -> CommandResult<&'a [u8]> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err(CommandError::invalid("Expected raw bytes")),
    }
}

/// Debug builds and the `smoke` feature only: `CERTINOVA_SMOKE_DIR` answers every dialog with
/// that folder, so the smoke and performance runs need no clicks. Release builds always ask.
fn preset_dir() -> Option<PathBuf> {
    if cfg!(any(debug_assertions, feature = "smoke")) {
        std::env::var_os("CERTINOVA_SMOKE_DIR").map(PathBuf::from)
    } else {
        None
    }
}

#[tauri::command(async)]
pub fn save_file_begin(
    app: tauri::AppHandle,
    outputs: tauri::State<'_, Outputs>,
    name: String,
    filter: Option<Filter>,
) -> CommandResult<Option<Picked>> {
    let path = match preset_dir() {
        Some(dir) => Some(dir.join(&name)),
        None => {
            let mut dialog = app.dialog().file().set_file_name(&name);
            if let Some(filter) = &filter {
                let extensions: Vec<&str> = filter.extensions.iter().map(String::as_str).collect();
                dialog = dialog.add_filter(&filter.name, &extensions);
            }
            dialog
                .blocking_save_file()
                .map(|path| path.into_path())
                .transpose()
                .map_err(|error| CommandError::new("io", error.to_string()))?
        }
    };
    path.map(|path| outputs.begin_file(path)).transpose()
}

#[tauri::command(async)]
pub fn save_file_write(
    request: Request<'_>,
    outputs: tauri::State<'_, Outputs>,
) -> CommandResult<()> {
    let (id, bytes) = id_and_rest(raw_body(&request)?)?;
    outputs.write_file(id, bytes)
}

#[tauri::command(async)]
pub fn save_file_finish(outputs: tauri::State<'_, Outputs>, id: u32) -> CommandResult<()> {
    outputs.finish_file(id)
}

#[tauri::command(async)]
pub fn save_file_abort(outputs: tauri::State<'_, Outputs>, id: u32) {
    outputs.abort_file(id)
}

#[tauri::command(async)]
pub fn folder_pick(
    app: tauri::AppHandle,
    outputs: tauri::State<'_, Outputs>,
    title: String,
) -> CommandResult<Option<Picked>> {
    let path = match preset_dir() {
        Some(dir) => Some(dir),
        None => app
            .dialog()
            .file()
            .set_title(title)
            .blocking_pick_folder()
            .map(|path| path.into_path())
            .transpose()
            .map_err(|error| CommandError::new("io", error.to_string()))?,
    };
    Ok(path.map(|path| outputs.begin_folder(path)))
}

#[tauri::command(async)]
pub fn folder_write(
    request: Request<'_>,
    outputs: tauri::State<'_, Outputs>,
) -> CommandResult<bool> {
    let (id, rest) = id_and_rest(raw_body(&request)?)?;
    let (name, bytes) = name_and_bytes(rest)?;
    outputs.write_new(id, name, bytes)
}

#[tauri::command(async)]
pub fn folder_finish(outputs: tauri::State<'_, Outputs>, id: u32) {
    outputs.finish_folder(id)
}

#[tauri::command(async)]
pub fn folder_abort(outputs: tauri::State<'_, Outputs>, id: u32) {
    outputs.abort_folder(id)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("certinova-files-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn streams_a_file_and_renames_it_into_place() {
        let dir = scratch("stream");
        let outputs = Outputs::default();
        let target = dir.join("Certificates.zip");
        std::fs::write(&target, b"old").unwrap();
        let picked = outputs.begin_file(target.clone()).unwrap();
        assert_eq!(picked.name, "Certificates.zip");
        outputs.write_file(picked.id, b"ab").unwrap();
        outputs.write_file(picked.id, b"cd").unwrap();
        // The file the person chose to replace stays until the export is complete.
        assert_eq!(std::fs::read(&target).unwrap(), b"old");
        outputs.finish_file(picked.id).unwrap();
        assert_eq!(std::fs::read(&target).unwrap(), b"abcd");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        assert!(outputs.write_file(picked.id, b"x").is_err());
    }

    #[test]
    fn aborting_a_file_leaves_nothing() {
        let dir = scratch("abort");
        let outputs = Outputs::default();
        let picked = outputs.begin_file(dir.join("a.pdf")).unwrap();
        outputs.write_file(picked.id, b"partial").unwrap();
        outputs.abort_file(picked.id);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 0);
    }

    #[test]
    fn never_replaces_a_file_in_a_folder() {
        let dir = scratch("folder");
        std::fs::write(dir.join("Ana.pdf"), b"mine").unwrap();
        let outputs = Outputs::default();
        let folder = outputs.begin_folder(dir.clone());
        assert!(!outputs.write_new(folder.id, "Ana.pdf", b"new").unwrap());
        assert!(outputs.write_new(folder.id, "Ana (2).pdf", b"new").unwrap());
        assert_eq!(std::fs::read(dir.join("Ana.pdf")).unwrap(), b"mine");
        assert_eq!(std::fs::read(dir.join("Ana (2).pdf")).unwrap(), b"new");
    }

    #[test]
    fn aborting_a_folder_removes_only_what_it_wrote() {
        let dir = scratch("folder-abort");
        std::fs::write(dir.join("keep.pdf"), b"mine").unwrap();
        let outputs = Outputs::default();
        let folder = outputs.begin_folder(dir.clone());
        outputs.write_new(folder.id, "new.pdf", b"x").unwrap();
        outputs.abort_folder(folder.id);
        let names: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        assert_eq!(names, vec!["keep.pdf"]);
        assert!(outputs.write_new(folder.id, "late.pdf", b"x").is_err());
    }

    #[test]
    fn refuses_names_that_leave_the_folder() {
        let dir = scratch("names");
        let outputs = Outputs::default();
        let folder = outputs.begin_folder(dir.join("inner"));
        for name in [
            "", ".", "..", "../x.pdf", "a/b.pdf", "a\\b.pdf", "/etc/x", "a\0b",
        ] {
            assert_eq!(
                outputs.write_new(folder.id, name, b"x").unwrap_err().code,
                "invalid",
                "{name:?}"
            );
        }
    }

    #[test]
    fn splits_request_bodies() {
        let mut body = 7u32.to_le_bytes().to_vec();
        body.extend_from_slice(&3u32.to_le_bytes());
        body.extend_from_slice(b"a.pdfxyz");
        let (id, rest) = id_and_rest(&body).unwrap();
        assert_eq!(id, 7);
        assert_eq!(name_and_bytes(rest).unwrap(), ("a.p", &b"dfxyz"[..]));
        assert!(id_and_rest(&[1, 2]).is_err());
        assert!(name_and_bytes(&[9, 0, 0, 0, b'a']).is_err());
    }
}

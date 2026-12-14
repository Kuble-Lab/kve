//! Optional Kuble Motion desktop integration. Install the engine in ~/.kuble-motion.
//! Only the native side chooses executable paths and the location of rendered media.
//! An editor document never supplies a path on the computer.
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Manager, State};
use tempfile::TempDir;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::AppState;

const MAX_PROJECT: usize = 8 * 1024 * 1024;
const MAX_MEDIA: u64 = 500 * 1024 * 1024;
const MAX_CHUNK: usize = 1024 * 1024;

#[derive(serde::Deserialize)]
pub struct MediaSlot {
    key: String,
    extension: String,
    size: u64,
}

struct Source {
    path: PathBuf,
    remaining: u64,
}

struct Staged {
    folder: TempDir,
    files: Vec<Source>,
}

struct Transfer {
    ticket: String,
    staged: Option<Staged>,
    cancel: CancellationToken,
}

#[derive(Default)]
pub struct MotionState(Mutex<Option<Transfer>>);

fn install_dir(home: &Path) -> PathBuf {
    home.join(".kuble-motion")
}

#[tauri::command]
pub fn motion_installed(state: State<'_, AppState>) -> bool {
    let dir = install_dir(&state.paths.home);
    dir.join("Kuble Motion.html").is_file() && dir.join("scripts/kuble-motion.js").is_file()
}

fn slot(key: &str) -> bool {
    let (prefix, index) = match key.rsplit_once(':') {
        Some(parts) => parts,
        None => return false,
    };
    let limit = match prefix {
        "asset" => 64,
        "input:videos" | "input:images" => 16,
        "input:audios" => 8,
        _ => return false,
    };
    index.parse::<usize>().is_ok_and(|i| i < limit && i.to_string() == index)
}

fn stage(project: String, slots: Vec<MediaSlot>) -> Result<Staged, String> {
    if project.len() > MAX_PROJECT || slots.len() > 40 {
        return Err("This composition is too large.".into());
    }
    let mut data: serde_json::Value = serde_json::from_str(&project).map_err(|_| "Invalid motion project.")?;
    if data["schema"] != "kuble.motion/v1" || !data["layers"].as_array().is_some_and(|v| !v.is_empty() && v.len() <= 60) {
        return Err("Add a layer to a Kuble Motion project before rendering.".into());
    }
    let folder = tempfile::Builder::new()
        .prefix("kve-motion-")
        .tempdir()
        .map_err(|_| "Cannot prepare the render folder.")?;
    let mut media = serde_json::Map::new();
    let mut files = Vec::new();
    let mut total = 0u64;
    for (index, item) in slots.into_iter().enumerate() {
        if !slot(&item.key)
            || media.contains_key(&item.key)
            || !matches!(
                item.extension.as_str(),
                "mp4"
                    | "webm"
                    | "mov"
                    | "m4v"
                    | "jpg"
                    | "jpeg"
                    | "png"
                    | "gif"
                    | "webp"
                    | "avif"
                    | "mp3"
                    | "m4a"
                    | "wav"
                    | "aac"
                    | "flac"
                    | "ogg"
            )
        {
            return Err("Unsupported media in the motion project.".into());
        }
        if item.size == 0 || item.size > MAX_MEDIA - total {
            return Err("Use up to 500 MB of video, audio and images.".into());
        }
        total += item.size;
        let name = format!("source-{index}.{}", item.extension);
        let path = folder.path().join(&name);
        fs::File::create(&path).map_err(|_| "Cannot stage motion media.")?;
        media.insert(item.key, name.into());
        files.push(Source {
            path,
            remaining: item.size,
        });
    }
    data["media"] = media.into();
    fs::write(folder.path().join("scene.kme.json"), data.to_string()).map_err(|_| "Cannot save the motion scene.")?;
    Ok(Staged { folder, files })
}

fn append(staged: &mut Staged, index: usize, bytes: &[u8]) -> Result<(), String> {
    let source = staged.files.get_mut(index).ok_or("Invalid motion media slot.")?;
    if bytes.is_empty() || bytes.len() > MAX_CHUNK || bytes.len() as u64 > source.remaining {
        return Err("Invalid motion media block.".into());
    }
    OpenOptions::new()
        .append(true)
        .open(&source.path)
        .and_then(|mut file| file.write_all(bytes))
        .map_err(|_| "Not enough space to stage motion media.")?;
    source.remaining -= bytes.len() as u64;
    Ok(())
}

#[tauri::command]
pub async fn motion_panel(state: State<'_, AppState>) -> Result<String, String> {
    let panel = install_dir(&state.paths.home).join("Kuble Motion.html");
    let missing = "Install Kuble Motion in the .kuble-motion folder in your home directory, then reopen this panel.";
    let metadata = tokio::fs::metadata(&panel).await.map_err(|_| missing)?;
    if !metadata.is_file() || metadata.len() > 16 * 1024 * 1024 {
        return Err(missing.into());
    }
    let html = tokio::fs::read_to_string(panel).await.map_err(|_| missing)?;
    let marker = r#"<meta name="kuble-motion-host" content="standalone">"#;
    if !html.contains(marker) {
        return Err("Update Kuble Motion to a version with desktop integration.".into());
    }
    Ok(html.replacen(marker, r#"<meta name="kuble-motion-host" content="desktop">"#, 1))
}

#[tauri::command]
pub async fn motion_begin(state: State<'_, MotionState>, project: String, slots: Vec<MediaSlot>) -> Result<String, String> {
    let staged = stage(project, slots)?;
    let ticket = Uuid::new_v4().to_string();
    let mut guard = state.0.lock().map_err(|_| "Motion is busy.")?;
    if guard.as_ref().is_some_and(|running| running.staged.is_none()) {
        return Err("Wait for the running motion render to finish.".into());
    }
    *guard = Some(Transfer {
        ticket: ticket.clone(),
        staged: Some(staged),
        cancel: CancellationToken::new(),
    });
    Ok(ticket)
}

#[tauri::command]
pub fn motion_chunk(state: State<'_, MotionState>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let headers = request.headers();
    let ticket = headers
        .get("x-motion-ticket")
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing motion ticket.")?;
    let index = headers
        .get("x-motion-index")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("Missing motion slot.")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected media bytes.".into());
    };
    let mut guard = state.0.lock().map_err(|_| "Motion is busy.")?;
    let staged = guard
        .as_mut()
        .filter(|t| t.ticket == ticket)
        .and_then(|t| t.staged.as_mut())
        .ok_or("This motion transfer is closed.")?;
    append(staged, index, bytes)
}

#[tauri::command]
pub fn motion_cancel(state: State<'_, MotionState>, ticket: String) -> Result<(), String> {
    let mut guard = state.0.lock().map_err(|_| "Motion is busy.")?;
    if let Some(transfer) = guard.as_ref().filter(|t| t.ticket == ticket) {
        transfer.cancel.cancel();
        if transfer.staged.is_some() {
            *guard = None;
        }
    }
    Ok(())
}

async fn render(
    home: PathBuf,
    resources: Option<PathBuf>,
    destination: PathBuf,
    staged: Staged,
    cancel: CancellationToken,
) -> Result<String, String> {
    if staged.files.iter().any(|file| file.remaining > 0) {
        return Err("Some media did not finish transferring.".into());
    }
    let engine = install_dir(&home);
    let env: HashMap<String, String> = tokio::task::spawn_blocking(move || crate::util::child_env(&home))
        .await
        .map_err(|_| "Cannot prepare the render environment.")?;
    let node = crate::host::spawn::find_on_path("node", &env).ok_or("Install Node.js 22.12 or later to render motion scenes.")?;
    let cli = engine.join("scripts").join("kuble-motion.js");
    if !cli.is_file() {
        return Err("Install the complete Kuble Motion package first.".into());
    }
    let mut command = tokio::process::Command::new(node);
    crate::util::hide_console(&mut command);
    command.env_clear();
    for (key, value) in &env {
        if matches!(
            key.to_ascii_uppercase().as_str(),
            "PATH"
                | "HOME"
                | "USERPROFILE"
                | "LOCALAPPDATA"
                | "APPDATA"
                | "SYSTEMROOT"
                | "WINDIR"
                | "PROGRAMFILES"
                | "PROGRAMFILES(X86)"
                | "TEMP"
                | "TMP"
                | "TMPDIR"
                | "USER"
                | "LANG"
                | "DISPLAY"
                | "XDG_RUNTIME_DIR"
                | "KME_BROWSER"
                | "KME_WORKERS"
        ) {
            command.env(key, value);
        }
    }
    for (tool, key) in [("ffmpeg", "FFMPEG_PATH"), ("ffprobe", "FFPROBE_PATH")] {
        if crate::host::spawn::find_on_path(tool, &env).is_none() {
            if let Some(binary) =
                crate::ffmpeg::find_tool(tool, &dirs::home_dir().ok_or("Home folder not found.")?, resources.as_deref())
            {
                command.env(key, binary);
            }
        }
    }
    tokio::fs::create_dir_all(&destination)
        .await
        .map_err(|_| "Cannot create the Kuble Motion output folder.")?;
    let target = destination.join(format!("Motion-{}.mp4", Uuid::new_v4()));
    command
        .current_dir(staged.folder.path())
        .kill_on_drop(true)
        .arg(cli)
        .args(["render", "scene.kme.json", "--no-cache", "-o"])
        .arg(&target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut child = command.spawn().map_err(|_| "Could not start Kuble Motion.")?;
    let result = tokio::select! {
        result = child.wait() => {
            if result.is_ok_and(|status| status.success()) && target.is_file() {
                return Ok(target.to_string_lossy().into_owned());
            }
            "Kuble Motion could not render this scene. Check the selected media, Chrome and FFmpeg."
        },
        _ = cancel.cancelled() => "Rendering cancelled.",
        _ = tokio::time::sleep(Duration::from_secs(3600)) => "The render took longer than an hour.",
    };
    let _ = child.kill().await;
    let _ = tokio::fs::remove_file(target).await;
    Err(result.into())
}

#[tauri::command]
pub async fn motion_render(
    app: AppHandle,
    state: State<'_, AppState>,
    jobs: State<'_, MotionState>,
    ticket: String,
) -> Result<String, String> {
    let destination = app
        .path()
        .video_dir()
        .or_else(|_| app.path().app_local_data_dir())
        .map_err(|_| "Video folder not found.")?
        .join("Kuble Motion");
    let (staged, cancel) = {
        let mut guard = jobs.0.lock().map_err(|_| "Motion is busy.")?;
        let transfer = guard
            .as_mut()
            .filter(|t| t.ticket == ticket)
            .ok_or("This transfer is closed.")?;
        let staged = transfer.staged.take().ok_or("This scene is already rendering.")?;
        (staged, transfer.cancel.clone())
    };
    let result = render(
        state.paths.home.clone(),
        app.path().resource_dir().ok(),
        destination,
        staged,
        cancel,
    )
    .await;
    let mut guard = jobs.0.lock().map_err(|_| "Motion is busy.")?;
    if guard.as_ref().is_some_and(|t| t.ticket == ticket) {
        *guard = None;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    fn input() -> String {
        serde_json::json!({"schema":"kuble.motion/v1","layers":[{"type":"image"}],"media":{"input:images:0":"private.png"}})
            .to_string()
    }
    fn source(extension: &str) -> MediaSlot {
        MediaSlot {
            key: "input:images:0".into(),
            extension: extension.into(),
            size: 3,
        }
    }
    #[test]
    fn only_selected_bytes_are_written() {
        let mut staged = stage(input(), vec![source("png")]).unwrap();
        let source = fs::read_to_string(staged.folder.path().join("scene.kme.json")).unwrap();
        assert!(!source.contains("private.png"));
        assert!(source.contains("source-0.png"));
        assert!(append(&mut staged, 1, &[1]).is_err());
        assert!(append(&mut staged, 0, &[1, 2, 3, 4]).is_err());
        append(&mut staged, 0, &[1, 2]).unwrap();
        append(&mut staged, 0, &[3]).unwrap();
        assert_eq!(staged.files[0].remaining, 0);
        assert!(append(&mut staged, 0, &[4]).is_err());
        let dir = staged.folder.path().to_owned();
        drop(staged);
        assert!(!dir.exists());
    }
    #[test]
    fn rejects_unknown_paths_and_invalid_projects() {
        for key in ["..", "../clip.mp4", "input:videos:-1", "asset:64", "input:other:0"] {
            assert!(!slot(key));
        }
        assert!(stage(input(), vec![source("../x")]).is_err());
        assert!(stage(input(), vec![source("png"), source("png")]).is_err());
        assert!(stage("{}".into(), vec![]).is_err());
        assert!(stage(
            input(),
            vec![MediaSlot {
                size: MAX_MEDIA + 1,
                ..source("png")
            }]
        )
        .is_err());
    }
}

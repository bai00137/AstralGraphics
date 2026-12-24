#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod files;
mod transfer;

use rfd::AsyncFileDialog;
use serde::Serialize;
use tauri::{Manager, WebviewWindow, WebviewWindowBuilder};

#[derive(Serialize)]
struct Document {
    name: String,
    text: String,
}

#[tauri::command]
async fn open_document(window: WebviewWindow) -> Result<Option<Document>, String> {
    let picked = AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("打开工程、图版或参数")
        .add_filter("AstralGraphics", &["astralgraphics", "json"])
        .pick_file()
        .await;
    let Some(file) = picked else {
        return Ok(None);
    };
    let path = file.path();
    let text = files::read_document(path)?;
    Ok(Some(Document {
        name: file.file_name(),
        text,
    }))
}

#[tauri::command]
async fn open_preset(window: WebviewWindow) -> Result<Option<String>, String> {
    let picked = AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("导入预设")
        .add_filter("AstralGraphics", &["agpreset"])
        .pick_file()
        .await;
    picked
        .map(|file| files::read_preset(file.path()))
        .transpose()
}

fn profile_dir(app: &tauri::App) -> std::io::Result<std::path::PathBuf> {
    // Tauri creates the directory before WebView2 reads its own profile override.
    if let Some(folder) = std::env::var_os("WEBVIEW2_USER_DATA_FOLDER")
        .map(std::path::PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        return Ok(folder);
    }
    if let Ok(local) = app.path().app_local_data_dir() {
        if std::fs::create_dir_all(&local).is_ok() {
            return Ok(local);
        }
    }
    Ok(std::env::current_exe()?.with_extension("WebView2"))
}

fn create_window(app: &tauri::App) -> tauri::Result<()> {
    WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
        .data_directory(profile_dir(app)?)
        .build()?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(transfer::Transfers::default())
        .on_page_load(|view, payload| {
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Started) {
                view.state::<transfer::Transfers>().reset();
            }
        })
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::Destroyed) {
                window.state::<transfer::Transfers>().reset();
            }
        })
        .setup(|app| {
            if let Err(error) = create_window(app) {
                rfd::MessageDialog::new()
                    .set_level(rfd::MessageLevel::Error)
                    .set_title("无法启动 AstralGraphics")
                    .set_description(format!(
                        "请检查 WebView2 运行环境和数据目录写入权限。\n{error}"
                    ))
                    .show();
                app.handle().exit(1);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            open_document,
            open_preset,
            transfer::save_document,
            transfer::begin_save,
            transfer::commit_chunk,
            transfer::write_chunk,
            transfer::finish_save,
            transfer::abort_save
        ])
        .run(tauri::generate_context!())
        .expect("无法启动 AstralGraphics");
}

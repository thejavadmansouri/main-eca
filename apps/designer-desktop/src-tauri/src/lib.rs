mod cad_commands;
mod dialog;

use cad_commands::{
    native_build_dxf_document, native_build_gcode_program, native_nest_sheets_core,
    DxfEntityInput, ExportDxfRequest, ExportDxfResponse, ExportGcodeRequest, ExportGcodeResponse,
    GcodeContourInput, NestPartInput, NestSheetsRequest, NestSheetsResponse,
};
use dialog::{open_file_dialog, save_file_dialog, write_utf8_atomic};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow};

const KEY_HANDLER: &str = r#"
window.__KARDO_DESIGNER_DESKTOP__ = true;
if (!window.__KARDO_DESKTOP_KEYS_BOUND__) {
  window.__KARDO_DESKTOP_KEYS_BOUND__ = true;
  document.addEventListener('keydown', function (e) {
    if (e.key === 'F11') {
      e.preventDefault();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('toggle_fullscreen');
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyR' || e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      location.reload();
    }
  });
}
"#;

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SaveFileResult {
    pub handled: bool,
    pub saved: bool,
    pub path: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct OpenFileResult {
    pub opened: bool,
    pub path: Option<String>,
    pub content: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInfo {
    pub app: String,
    pub version: String,
    pub platform: String,
    pub offline: bool,
    pub kernel: String,
}

fn ensure_main_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("دسترسی غیرمجاز".to_string());
    }
    Ok(())
}

fn autosave_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("مسیر ذخیره خودکار در دسترس نیست: {e}"))?;
    Ok(dir.join("autosave-project.json"))
}

#[tauri::command]
fn save_project_file(
    window: WebviewWindow,
    content: String,
    default_name: Option<String>,
) -> Result<SaveFileResult, String> {
    ensure_main_window(&window)?;
    let name = default_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "kardo-project.json".to_string());
    match save_file_dialog(&name, "json", "Kardo Project")? {
        Some(path) => {
            write_utf8_atomic(&path, &content)?;
            Ok(SaveFileResult {
                handled: true,
                saved: true,
                path: Some(path.to_string_lossy().to_string()),
            })
        }
        None => Ok(SaveFileResult {
            handled: true,
            saved: false,
            path: None,
        }),
    }
}

#[tauri::command]
fn open_project_file(window: WebviewWindow) -> Result<OpenFileResult, String> {
    ensure_main_window(&window)?;
    match open_file_dialog("json", "Kardo Project")? {
        Some(path) => {
            let content = fs::read_to_string(&path)
                .map_err(|e| format!("خواندن فایل پروژه ناموفق بود: {e}"))?;
            Ok(OpenFileResult {
                opened: true,
                path: Some(path.to_string_lossy().to_string()),
                content: Some(content),
            })
        }
        None => Ok(OpenFileResult {
            opened: false,
            path: None,
            content: None,
        }),
    }
}

#[tauri::command]
fn save_text_file_dialog(
    window: WebviewWindow,
    content: String,
    default_name: Option<String>,
    extension: Option<String>,
    filter_name: Option<String>,
) -> Result<SaveFileResult, String> {
    ensure_main_window(&window)?;
    let ext = extension
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "txt".to_string());
    let name = default_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("kardo-export.{ext}"));
    let filter = filter_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Kardo File".to_string());

    match save_file_dialog(&name, &ext, &filter)? {
        Some(path) => {
            write_utf8_atomic(&path, &content)?;
            Ok(SaveFileResult {
                handled: true,
                saved: true,
                path: Some(path.to_string_lossy().to_string()),
            })
        }
        None => Ok(SaveFileResult {
            handled: true,
            saved: false,
            path: None,
        }),
    }
}

#[tauri::command]
fn read_autosave_draft(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    ensure_main_window(&window)?;
    let path = autosave_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| format!("خواندن فایل بازیابی خودکار ناموفق بود: {e}"))
}

#[tauri::command]
fn write_autosave_draft(
    app: AppHandle,
    window: WebviewWindow,
    content: String,
) -> Result<bool, String> {
    ensure_main_window(&window)?;
    let path = autosave_path(&app)?;
    write_utf8_atomic(&path, &content)?;
    Ok(true)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn native_nest_sheets(
    window: WebviewWindow,
    sheet_width: f64,
    sheet_height: f64,
    kerf: Option<f64>,
    trim: Option<f64>,
    split_rule: Option<String>,
    parts: Vec<NestPartInput>,
) -> Result<NestSheetsResponse, String> {
    ensure_main_window(&window)?;
    let req = NestSheetsRequest {
        sheet_width,
        sheet_height,
        kerf: kerf.unwrap_or(4.0),
        trim: trim.unwrap_or(10.0),
        split_rule: split_rule.unwrap_or_else(|| "shorterAxis".to_string()),
        parts,
    };
    Ok(native_nest_sheets_core(&req))
}

#[tauri::command]
fn native_export_dxf(
    window: WebviewWindow,
    entities: Vec<DxfEntityInput>,
    default_layer: Option<String>,
) -> Result<ExportDxfResponse, String> {
    ensure_main_window(&window)?;
    let req = ExportDxfRequest {
        entities,
        default_layer: default_layer.unwrap_or_else(|| "CAD_PANELS".to_string()),
    };
    Ok(native_build_dxf_document(&req))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn native_export_gcode(
    window: WebviewWindow,
    contours: Vec<GcodeContourInput>,
    cut_depth_mm: Option<f64>,
    safe_z_mm: Option<f64>,
    feed_xy: Option<f64>,
    feed_z: Option<f64>,
    spindle_rpm: Option<u32>,
) -> Result<ExportGcodeResponse, String> {
    ensure_main_window(&window)?;
    let req = ExportGcodeRequest {
        contours,
        cut_depth_mm: cut_depth_mm.unwrap_or(18.0),
        safe_z_mm: safe_z_mm.unwrap_or(15.0),
        feed_xy: feed_xy.unwrap_or(2400.0),
        feed_z: feed_z.unwrap_or(600.0),
        spindle_rpm: spindle_rpm.unwrap_or(18000),
    };
    Ok(native_build_gcode_program(&req))
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) -> Result<bool, String> {
    ensure_main_window(&window)?;
    let next = !window.is_fullscreen().unwrap_or(false);
    window
        .set_fullscreen(next)
        .map_err(|e| format!("تغییر حالت تمام‌صفحه ناموفق بود: {e}"))?;
    Ok(next)
}

#[tauri::command]
fn get_desktop_info(window: WebviewWindow) -> Result<DesktopInfo, String> {
    ensure_main_window(&window)?;
    Ok(DesktopInfo {
        app: "Kardo Design".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: std::env::consts::OS.to_string(),
        offline: true,
        kernel: "kardo-cad-core".to_string(),
    })
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.eval(KEY_HANDLER);
            }
            Ok(())
        })
        .on_page_load(|window, _| {
            if window.label() == "main" {
                let _ = window.eval(KEY_HANDLER);
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_project_file,
            open_project_file,
            save_text_file_dialog,
            read_autosave_draft,
            write_autosave_draft,
            native_nest_sheets,
            native_export_dxf,
            native_export_gcode,
            toggle_fullscreen,
            get_desktop_info,
        ])
        .run(tauri::generate_context!())
        .expect("اجرای کاردو دیزاین دسکتاپ با خطا مواجه شد");
}

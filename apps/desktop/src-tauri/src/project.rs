use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const DEFAULT_DRAFT_ID: &str = "current.json";

/// نام فایل/پیش‌نویس را پیش از ترکیب با مسیر پوشه اعتبارسنجی می‌کند تا
/// از خروج از مسیر (path traversal) جلوگیری شود.
pub fn sanitize_entry_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 160 {
        return Err("نام فایل نامعتبر است.".to_string());
    }
    if trimmed == "." || trimmed == ".." || trimmed.starts_with('.') {
        return Err("نام فایل نمی‌تواند با نقطه شروع شود.".to_string());
    }
    if trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err("کاراکتر غیرمجاز در نام فایل وجود دارد.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn read_file_in_dir(dir: &Path, name: &str) -> Result<Option<String>, String> {
    let safe_name = sanitize_entry_name(name)?;
    let path = dir.join(safe_name);
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| format!("خواندن فایل ناموفق بود: {e}"))
}

pub fn write_file_in_dir(dir: &Path, name: &str, content: &str) -> Result<PathBuf, String> {
    let safe_name = sanitize_entry_name(name)?;
    fs::create_dir_all(dir).map_err(|e| format!("ساخت پوشه ناموفق بود: {e}"))?;
    let path = dir.join(safe_name);
    fs::write(&path, content).map_err(|e| format!("ذخیره فایل ناموفق بود: {e}"))?;
    Ok(path)
}

fn studio_subdir(app: &AppHandle, folder: &str) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("مسیر داده برنامه پیدا نشد: {e}"))?;
    let dir = base.join(folder);
    fs::create_dir_all(&dir).map_err(|e| format!("ساخت پوشه ناموفق بود: {e}"))?;
    Ok(dir)
}

#[tauri::command]
pub fn read_studio_draft(app: AppHandle, draft_id: Option<String>) -> Result<Option<String>, String> {
    let dir = studio_subdir(&app, "studio-drafts")?;
    let name = draft_id.as_deref().unwrap_or(DEFAULT_DRAFT_ID);
    read_file_in_dir(&dir, name)
}

#[tauri::command]
pub fn write_studio_draft(
    app: AppHandle,
    content: String,
    draft_id: Option<String>,
) -> Result<String, String> {
    let dir = studio_subdir(&app, "studio-drafts")?;
    let name = draft_id.as_deref().unwrap_or(DEFAULT_DRAFT_ID);
    let path = write_file_in_dir(&dir, name, &content)?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn export_studio_file(
    app: AppHandle,
    file_name: String,
    content: String,
) -> Result<String, String> {
    let dir = studio_subdir(&app, "studio-exports")?;
    let path = write_file_in_dir(&dir, &file_name, &content)?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_test_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("time")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("kardo_project_test_{tag}_{nanos}"));
        fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    #[test]
    fn round_trips_draft_and_export_inside_dir() {
        let dir = temp_test_dir("roundtrip");
        let draft_path =
            write_file_in_dir(&dir, "kitchen-1.json", "{\"width\":2400}").expect("write draft");
        assert!(draft_path.exists());
        let loaded = read_file_in_dir(&dir, "kitchen-1.json").expect("read draft");
        assert_eq!(loaded.as_deref(), Some("{\"width\":2400}"));
        assert_eq!(read_file_in_dir(&dir, "missing.json").expect("missing"), None);

        let exp_path =
            write_file_in_dir(&dir, "cutlist.csv", "part,qty\nside,2").expect("write export");
        assert!(exp_path.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_path_traversal_and_invalid_names() {
        for bad in [
            "",
            "   ",
            ".",
            "..",
            ".hidden",
            "../secret.json",
            "sub/file.json",
            "sub\\file.json",
            "C:evil.txt",
            "bad\0name",
        ] {
            assert!(
                sanitize_entry_name(bad).is_err(),
                "expected rejection for {bad:?}"
            );
        }
    }
}

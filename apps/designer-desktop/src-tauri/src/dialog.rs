use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Atomically write UTF-8 text to `path` using a sibling temp file followed by rename.
pub fn write_utf8_atomic(path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("ساخت پوشه مقصد ناموفق بود: {e}"))?;
        }
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_name = format!(".{file_name}.{}.{seq}.tmp", std::process::id());
    let tmp_path = path.with_file_name(tmp_name);

    fs::write(&tmp_path, content.as_bytes())
        .map_err(|e| format!("نوشتن فایل موقت ناموفق بود: {e}"))?;

    if let Err(rename_err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("ذخیره نهایی فایل ناموفق بود: {rename_err}"));
    }
    Ok(())
}

#[cfg(windows)]
mod imp {
    use std::path::PathBuf;
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Controls::Dialogs::{
        CommDlgExtendedError, GetOpenFileNameW, GetSaveFileNameW, OFN_FILEMUSTEXIST,
        OFN_NOCHANGEDIR, OFN_OVERWRITEPROMPT, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };

    fn build_filter(filter_name: &str, ext: &str) -> Vec<u16> {
        let clean_ext = ext.trim().trim_start_matches('.');
        let pattern = if clean_ext.is_empty() {
            "*.*".to_string()
        } else {
            format!("*.{clean_ext}")
        };
        let label = if filter_name.trim().is_empty() {
            format!("Files ({pattern})")
        } else {
            format!("{} ({pattern})", filter_name.trim())
        };
        let mut wide: Vec<u16> = Vec::new();
        wide.extend(label.encode_utf16());
        wide.push(0);
        wide.extend(pattern.encode_utf16());
        wide.push(0);
        wide.extend("All Files (*.*)".encode_utf16());
        wide.push(0);
        wide.extend("*.*".encode_utf16());
        wide.push(0);
        wide.push(0);
        wide
    }

    fn to_wide_opt(s: &str) -> Vec<u16> {
        let clean = s.trim().trim_start_matches('.');
        clean.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn extract_path(buf: &[u16]) -> Option<PathBuf> {
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        if end == 0 {
            return None;
        }
        Some(PathBuf::from(String::from_utf16_lossy(&buf[..end])))
    }

    pub fn save_file_dialog(
        default_name: &str,
        extension: &str,
        filter_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        let filter = build_filter(filter_name, extension);
        let def_ext = to_wide_opt(extension);
        let mut file_buf = vec![0u16; 4096];
        for (slot, ch) in file_buf.iter_mut().zip(default_name.encode_utf16()) {
            *slot = ch;
        }

        let mut ofn = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            hwndOwner: HWND::default(),
            lpstrFilter: PCWSTR(filter.as_ptr()),
            nFilterIndex: 1,
            lpstrFile: PWSTR(file_buf.as_mut_ptr()),
            nMaxFile: file_buf.len() as u32,
            lpstrDefExt: if def_ext.len() > 1 {
                PCWSTR(def_ext.as_ptr())
            } else {
                PCWSTR::null()
            },
            Flags: OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
            ..Default::default()
        };

        let ok = unsafe { GetSaveFileNameW(&mut ofn).as_bool() };
        if ok {
            return Ok(extract_path(&file_buf));
        }
        let code = unsafe { CommDlgExtendedError().0 };
        if code == 0 {
            Ok(None)
        } else {
            Err(format!("خطای پنجره ذخیره فایل ویندوز (کد {code})"))
        }
    }

    pub fn open_file_dialog(
        extension: &str,
        filter_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        let filter = build_filter(filter_name, extension);
        let mut file_buf = vec![0u16; 4096];

        let mut ofn = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            hwndOwner: HWND::default(),
            lpstrFilter: PCWSTR(filter.as_ptr()),
            nFilterIndex: 1,
            lpstrFile: PWSTR(file_buf.as_mut_ptr()),
            nMaxFile: file_buf.len() as u32,
            Flags: OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
            ..Default::default()
        };

        let ok = unsafe { GetOpenFileNameW(&mut ofn).as_bool() };
        if ok {
            return Ok(extract_path(&file_buf));
        }
        let code = unsafe { CommDlgExtendedError().0 };
        if code == 0 {
            Ok(None)
        } else {
            Err(format!("خطای پنجره باز کردن فایل ویندوز (کد {code})"))
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use std::path::PathBuf;

    pub fn save_file_dialog(
        _default_name: &str,
        _extension: &str,
        _filter_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        Err("پنجره ذخیره بومی فقط در ویندوز پیاده‌سازی شده است".to_string())
    }

    pub fn open_file_dialog(
        _extension: &str,
        _filter_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        Err("پنجره باز کردن بومی فقط در ویندوز پیاده‌سازی شده است".to_string())
    }
}

pub fn save_file_dialog(
    default_name: &str,
    extension: &str,
    filter_name: &str,
) -> Result<Option<PathBuf>, String> {
    imp::save_file_dialog(default_name, extension, filter_name)
}

pub fn open_file_dialog(extension: &str, filter_name: &str) -> Result<Option<PathBuf>, String> {
    imp::open_file_dialog(extension, filter_name)
}

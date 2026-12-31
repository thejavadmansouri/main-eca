mod config;
mod printer;
mod project;

use config::{load_config, normalize_server_url, save_config, AppConfig};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    webview::NewWindowResponse,
    AppHandle, Emitter, Listener, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

/// وقتی صفحه اجازه‌ی بستن داد، دفعه‌ی بعد جلوی بسته شدن گرفته نمی‌شود.
/// بدون این، حلقه‌ی بی‌پایان می‌شد: بستن → جلوگیری → بستن → …
static CLOSE_APPROVED: AtomicBool = AtomicBool::new(false);

/// شمارنده‌ی درخواست‌های بستن و آخرین درخواستی که فرانت‌اند آن را تحویل گرفته است.
/// اگر صفحه زنده نباشد (آفلاین، خطا، صفحه بدون شنونده) در مهلت کوتاه پنجره بسته می‌شود؛
/// اگر فرانت‌اند پیام `app-close-handled` را بفرستد، تایمر مزاحم دیالوگ بک‌آپ نمی‌شود.
static CLOSE_REQUEST_ID: AtomicU64 = AtomicU64::new(0);
static CLOSE_ACKED_ID: AtomicU64 = AtomicU64::new(0);

const CLOSE_FALLBACK_TIMEOUT: Duration = Duration::from_millis(1800);

/// شمارنده‌ی پنجره‌های بازشده (window.open).
///
/// هر پنجره‌ی بازشده به یک label یکتا نیاز دارد — اگر label تکراری باشد،
/// ساختن پنجره شکست می‌خورد. این شمارنده ساده همان یکتایی را می‌دهد.
static POPUP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// اسکریپتی که پیش از بارگذاری صفحه تزریق می‌شود.
///
/// F11 و Ctrl+R را اینجا می‌گیریم، نه با global shortcut — میانبر سراسری کلید را
/// از کل ویندوز می‌دزدد، حتی وقتی برنامه‌ی ما فوکوس ندارد.
const KEY_HANDLER: &str = r#"
document.addEventListener('keydown', function (e) {
  if (e.key === 'F11') {
    e.preventDefault();
    window.__TAURI__.core.invoke('toggle_fullscreen');
  } else if ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R')) {
    e.preventDefault();
    location.reload();
  }
});
"#;

fn is_tauri_local_url(url: &Url) -> bool {
    match url.scheme() {
        "tauri" => true,
        "http" | "https" => matches!(url.host_str(), Some("tauri.localhost")),
        _ => false,
    }
}

fn is_bundled_page(url: &Url) -> bool {
    is_tauri_local_url(url)
        || (cfg!(debug_assertions) && url.origin().ascii_serialization() == "http://localhost:5183")
}

fn is_same_http_origin(candidate: &Url, allowed: &Url) -> bool {
    if !matches!(allowed.scheme(), "http" | "https") {
        return false;
    }
    if !matches!(candidate.scheme(), "http" | "https" | "blob") {
        return false;
    }
    candidate.origin() == allowed.origin()
}

fn allowed_server_urls(server_url: &str, include_debug_localhost: bool) -> Vec<Url> {
    let mut urls = Vec::new();
    let trimmed = server_url.trim();
    if !trimmed.is_empty() {
        if let Ok(parsed) = trimmed.parse::<Url>() {
            if matches!(parsed.scheme(), "http" | "https") {
                urls.push(parsed);
            }
        }
    }
    if include_debug_localhost {
        if let Ok(local_dev) = "http://localhost:3001".parse::<Url>() {
            urls.push(local_dev);
        }
    }
    urls
}

fn is_trusted_app_url(
    url: &Url,
    server_url: &str,
    include_debug_localhost: bool,
    allow_about_blank: bool,
) -> bool {
    if allow_about_blank && url.as_str() == "about:blank" {
        return true;
    }
    if is_tauri_local_url(url) {
        return true;
    }
    allowed_server_urls(server_url, include_debug_localhost)
        .iter()
        .any(|allowed| is_same_http_origin(url, allowed))
}

fn is_trusted_runtime_url(app: &AppHandle, url: &Url, allow_about_blank: bool) -> bool {
    let cfg = load_config(app);
    is_trusted_app_url(url, &cfg.server_url, cfg!(debug_assertions), allow_about_blank)
}

#[tauri::command]
fn get_server_url(app: AppHandle, window: WebviewWindow) -> Result<String, String> {
    if !matches!(window.label(), "main" | "setup") {
        return Err("دسترسی غیرمجاز".to_string());
    }
    Ok(load_config(&app).server_url)
}

#[tauri::command]
fn get_config(app: AppHandle, window: WebviewWindow) -> Result<AppConfig, String> {
    if !(matches!(window.label(), "main" | "setup") || window.label().starts_with("popup-")) {
        return Err("دسترسی غیرمجاز".to_string());
    }
    Ok(load_config(&app))
}

/// ذخیره‌ی آدرس سرور و بارگذاری دوباره‌ی پنجره‌ی اصلی روی آدرس جدید.
#[tauri::command]
fn update_server_url(
    app: AppHandle,
    window: WebviewWindow,
    url: String,
) -> Result<String, String> {
    if window.label() != "setup" {
        return Err("تغییر آدرس سرور فقط از پنجره‌ی تنظیمات مجاز است".to_string());
    }

    let normalized = normalize_server_url(&url)?;

    let mut cfg = load_config(&app);
    cfg.server_url = normalized.clone();
    save_config(&app, &cfg)?;

    // اگر پنجره‌ی اصلی باز است، همان‌جا به آدرس جدید برود؛ وگرنه ساخته شود.
    match app.get_webview_window("main") {
        Some(win) => {
            let parsed: tauri::Url = normalized
                .parse()
                .map_err(|_| "آدرس معتبر نیست".to_string())?;
            win.navigate(parsed)
                .map_err(|e| format!("بارگذاری آدرس جدید ناموفق بود: {e}"))?;
            let _ = win.set_focus();
        }
        None => {
            open_main_window(&app, &normalized)
                .map_err(|e| format!("باز کردن پنجره ناموفق بود: {e}"))?;
        }
    }

    // پنجره‌ی تنظیمات دیگر لازم نیست.
    if let Some(setup) = app.get_webview_window("setup") {
        let _ = setup.close();
    }

    Ok(normalized)
}

#[tauri::command]
fn set_printer_name(app: AppHandle, window: WebviewWindow, name: String) -> Result<(), String> {
    if !(matches!(window.label(), "main" | "setup") || window.label().starts_with("popup-")) {
        return Err("دسترسی غیرمجاز".to_string());
    }
    let mut cfg = load_config(&app);
    cfg.printer_name = name;
    save_config(&app, &cfg)
}

#[tauri::command]
fn set_label_printer_name(
    app: AppHandle,
    window: WebviewWindow,
    name: String,
) -> Result<(), String> {
    if !matches!(window.label(), "main" | "setup") {
        return Err("دسترسی غیرمجاز".to_string());
    }
    let mut cfg = load_config(&app);
    cfg.label_printer_name = name;
    save_config(&app, &cfg)
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow, app: AppHandle) -> Result<(), String> {
    if window.label() != "main" {
        return Err("دسترسی غیرمجاز".to_string());
    }
    if let Some(win) = app.get_webview_window("main") {
        let now = win.is_fullscreen().unwrap_or(false);
        win.set_fullscreen(!now)
            .map_err(|e| format!("تغییر حالت تمام‌صفحه ناموفق بود: {e}"))?;
    }
    Ok(())
}

/// صفحه پس از تصمیم کاربر (بک‌آپ گرفت یا بی‌خیال شد) این را صدا می‌زند.
#[tauri::command]
fn approve_close(app: AppHandle, window: WebviewWindow) {
    if window.label() != "main" {
        return;
    }
    CLOSE_APPROVED.store(true, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    }
}

#[tauri::command]
fn open_settings(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    if !matches!(window.label(), "main" | "setup") {
        return Err("دسترسی غیرمجاز".to_string());
    }
    open_setup_window(&app).map_err(|e| format!("باز کردن تنظیمات ناموفق بود: {e}"))
}

fn open_main_window(app: &AppHandle, url: &str) -> tauri::Result<()> {
    // هر بار پنجره‌ی اصلی ساخته می‌شود وضعیت تایید بستن باید بازنشانی شود.
    CLOSE_APPROVED.store(false, Ordering::SeqCst);
    CLOSE_ACKED_ID.store(CLOSE_REQUEST_ID.load(Ordering::SeqCst), Ordering::SeqCst);

    let parsed: tauri::Url = url
        .parse()
        .unwrap_or_else(|_| "http://localhost:3001".parse().unwrap());

    // برای پنجره‌های بازشده باید یک AppHandle مالکانه داشته باشیم — closure
    // باید 'static باشد و نمی‌تواند از مرجعِ تابع قرض بگیرد.
    let app_owned = app.clone();
    let app_main_nav = app.clone();

    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(parsed))
        // Let WebView2 deliver dropped files to the web messenger.
        .disable_drag_drop_handler()
        .title("کاردو — مدیریت، انبار و کارگاه")
        .inner_size(1280.0, 800.0)
        .min_inner_size(1024.0, 700.0)
        .center()
        // روی دستگاهِ پیشخوان پنجره باید کلِ صفحه را بگیرد.
        //
        // maximized و نه fullscreen: نوارِ ویندوز باید در دسترس بماند (چاپگر،
        // فایل‌ها، خودِ سرور). تمام‌صفحه‌ی واقعی با همان کلیدِ F11 و دکمه‌ی
        // داخلِ برنامه در دسترس است، وقتی کسی واقعاً بخواهد.
        .maximized(true)
        .resizable(true)
        .initialization_script(KEY_HANDLER)
        .on_navigation(move |nav_url| is_trusted_runtime_url(&app_main_nav, nav_url, false))
        // پنجره‌های بازشده (window.open) — چاپ فاکتور، پیش‌فاکتور، صورت‌حساب،
        // کاردکس و… — باید واقعاً باز شوند، ولی فقط برای مبدأ معتبر سرور.
        .on_new_window(move |url, features| {
            if !is_trusted_runtime_url(&app_owned, &url, true) {
                return NewWindowResponse::Deny;
            }

            let label = format!("popup-{}", POPUP_COUNTER.fetch_add(1, Ordering::SeqCst));
            let app = app_owned.clone();
            let app_popup_nav = app_owned.clone();
            let mut builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::External(url))
                .disable_drag_drop_handler()
                .title("Warehouse OS")
                .inner_size(1100.0, 800.0)
                .min_inner_size(640.0, 480.0)
                .center()
                .resizable(true)
                .on_navigation(move |nav_url| {
                    is_trusted_runtime_url(&app_popup_nav, nav_url, true)
                });

            // ابعاد پیشنهادیِ صفحه (اگر window.open ابعاد خواسته باشد) را
            // منتقل می‌کنیم؛ وگرنه پیش‌فرضِ بالایی می‌ماند.
            builder = builder.window_features(features);

            match builder.build() {
                Ok(window) => NewWindowResponse::Create { window },
                Err(_) => NewWindowResponse::Deny,
            }
        });

    // پورتِ دیباگِ WebView2 — فقط برای پشتیبانی و تست.
    //
    // wry همیشه آرگومان‌های مرورگر را برنامه‌نویسی‌شده ست می‌کند، پس متغیرِ
    // محیطیِ WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS هیچ‌وقت اعمال نمی‌شود؛
    // تنها راهِ رسمی همین هوک است. در نصبِ عادی این شاخه اجرا نمی‌شود و
    // آرگومان‌های پیش‌فرضِ wry دست‌نخورده می‌مانند.
    let devtools_port = std::env::var("WOOS_DEVTOOLS_PORT").ok().filter(|p| !p.trim().is_empty());
    if let Some(port) = devtools_port {
        builder = builder.additional_browser_args(&format!(
            "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
        ));
    }

    let window = builder.build()?;

    window.listen("app-close-handled", |_| {
        CLOSE_ACKED_ID.store(CLOSE_REQUEST_ID.load(Ordering::SeqCst), Ordering::SeqCst);
    });

    // پیش از بستن، از صفحه بپرس آیا بک‌آپ لازم است.
    //
    // چرا از صفحه و نه از خود Rust: توکن ورود فقط در صفحه‌ی وب هست، پس تنها
    // آنجاست که می‌شود وضعیت بک‌آپ را از سرور پرسید. Rust بستن را نگه می‌دارد
    // و تصمیم را به صفحه می‌سپارد؛ اگر صفحه پاسخ ندهد، تایمر احتیاطی پنجره را می‌بندد.
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            if CLOSE_APPROVED.load(Ordering::SeqCst) {
                return; // کاربر قبلاً تصمیم گرفته؛ بگذار بسته شود
            }
            api.prevent_close();
            let req_id = CLOSE_REQUEST_ID.fetch_add(1, Ordering::SeqCst) + 1;
            if let Some(win) = handle.get_webview_window("main") {
                let _ = win.emit_to("main", "app-close-requested", ());
            }

            let handle_timer = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(CLOSE_FALLBACK_TIMEOUT);
                if CLOSE_APPROVED.load(Ordering::SeqCst) {
                    return;
                }
                if CLOSE_ACKED_ID.load(Ordering::SeqCst) >= req_id {
                    return;
                }
                CLOSE_APPROVED.store(true, Ordering::SeqCst);
                if let Some(win) = handle_timer.get_webview_window("main") {
                    let _ = win.close();
                }
            });
        }
    });

    Ok(())
}

/// صفحه‌ی تنظیمات، از فایل‌های محلیِ بسته‌بندی‌شده بارگذاری می‌شود.
///
/// این پاسخِ مسئله‌ی «اولین اجرا» است: پیش از آنکه آدرس سرور معلوم باشد،
/// هیچ صفحه‌ای برای نمایش وجود ندارد. یک صفحه‌ی محلی کوچک این بن‌بست را باز می‌کند.
fn open_setup_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window("setup") {
        let _ = win.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(app, "setup", WebviewUrl::App("setup.html".into()))
        .title("تنظیمات اتصال")
        .inner_size(560.0, 520.0)
        .resizable(false)
        .center()
        .on_navigation(is_bundled_page)
        .build()?;

    Ok(())
}

fn open_local_window(app: &AppHandle, studio: bool) -> tauri::Result<()> {
    let (label, page, title) = if studio {
        ("studio", "index.html", "کاردو دیزاین")
    } else {
        ("workspace", "workspace.html", "فضای کار کاردو")
    };
    if let Some(window) = app.get_webview_window(label) {
        window.unminimize()?;
        return window.set_focus();
    }
    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()))
        .title(title)
        .inner_size(if studio { 1360.0 } else { 820.0 }, if studio { 850.0 } else { 600.0 })
        .min_inner_size(if studio { 800.0 } else { 520.0 }, 480.0)
        .center()
        .maximized(studio)
        .on_navigation(is_bundled_page);
    if studio {
        builder = builder.initialization_script("window.__KARDO_DESKTOP_STUDIO__ = true;");
    }
    builder.build()?;
    Ok(())
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum Area { Studio, Settings, Erp, Wood, Pos, Workshop }

#[tauri::command]
async fn open_workspace_area(app: AppHandle, window: WebviewWindow, area: Area) -> Result<(), String> {
    if window.label() != "workspace" {
        return Err("دسترسی غیرمجاز".into());
    }
    let route = match area {
        Area::Studio => return open_local_window(&app, true).map_err(|e| e.to_string()),
        Area::Settings => return open_setup_window(&app).map_err(|e| e.to_string()),
        Area::Erp => "",
        Area::Wood => "/admin/wood-industry",
        Area::Pos => "/admin/pos",
        Area::Workshop => "/admin/wood-industry/station",
    };
    let config = load_config(&app);
    let server = if config.server_url.is_empty() && cfg!(debug_assertions) {
        "http://localhost:3001"
    } else { &config.server_url };
    if server.is_empty() {
        return open_setup_window(&app).map_err(|e| e.to_string());
    }
    let mut url = Url::parse(server).map_err(|e| e.to_string())?;
    if !route.is_empty() {
        url.set_path(route);
        url.set_query(None);
        url.set_fragment(None);
    }
    if let Some(main) = app.get_webview_window("main") {
        main.navigate(url).map_err(|e| e.to_string())?;
        main.unminimize().map_err(|e| e.to_string())?;
        main.set_focus().map_err(|e| e.to_string())
    } else {
        open_main_window(&app, url.as_str()).map_err(|e| e.to_string())
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    // منوی حداقلی — کاربر فروشنده است، نه توسعه‌دهنده.
    let settings = MenuItem::with_id(app, "settings", "تنظیمات اتصال و پرینتر", true, None::<&str>)?;
    let workspace = MenuItem::with_id(app, "workspace", "فضای کار کاردو", true, None::<&str>)?;
    let studio = MenuItem::with_id(app, "studio", "کاردو دیزاین", true, None::<&str>)?;
    let close = PredefinedMenuItem::close_window(app, Some("بستن پنجره"))?;
    let file = Submenu::with_items(app, "برنامه", true, &[&workspace, &studio, &settings, &close])?;
    Menu::with_items(app, &[&file])
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();

            let menu = build_menu(&handle)?;
            app.set_menu(menu)?;

            let cfg = load_config(&handle);

            // در حالت توسعه همیشه به سرور محلی Next.js وصل شو.
            // در حالت انتشار، آدرس تنظیم‌شده — و اگر تنظیم نشده، صفحه‌ی تنظیمات.
            if cfg.server_url.trim().is_empty() || cfg!(debug_assertions) {
                open_local_window(&handle, false)?;
            } else {
                open_main_window(&handle, &cfg.server_url)?;
            }

            Ok(())
        })
        .on_menu_event(|app, event| {
            match event.id().as_ref() {
                "settings" => { let _ = open_setup_window(app); }
                "workspace" => { let _ = open_local_window(app, false); }
                "studio" => { let _ = open_local_window(app, true); }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_server_url,
            get_config,
            update_server_url,
            set_printer_name,
            toggle_fullscreen,
            open_settings,
            approve_close,
            printer::list_printers,
            printer::print_receipt,
            printer::print_tsp_label,
            printer::test_print,
            set_label_printer_name,
            open_workspace_area,
            project::read_studio_draft,
            project::write_studio_draft,
            project::export_studio_file,
        ])
        .run(tauri::generate_context!())
        .expect("اجرای برنامه‌ی Tauri با خطا مواجه شد");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u(s: &str) -> Url {
        s.parse().expect("valid test url")
    }

    #[test]
    fn allows_configured_origin_and_paths() {
        let server = "http://192.168.1.50:3001";
        assert!(is_trusted_app_url(
            &u("http://192.168.1.50:3001/admin/print/invoice/123"),
            server,
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("http://192.168.1.50:3001/login"),
            server,
            false,
            false,
        ));
    }

    #[test]
    fn handles_default_ports_and_case_insensitive_host() {
        assert!(is_trusted_app_url(
            &u("http://pos.local:80/admin/pos"),
            "http://POS.LOCAL",
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("http://pos.local/admin/pos"),
            "http://pos.local:80",
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("https://pos.example.com:443/admin/print/invoice/1"),
            "https://pos.example.com",
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("https://pos.example.com/admin/print/invoice/1"),
            "https://pos.example.com:443",
            false,
            false,
        ));
    }

    #[test]
    fn rejects_external_and_mismatched_origins() {
        let server = "http://192.168.1.50:3001";
        assert!(!is_trusted_app_url(
            &u("https://evil.com/admin/print/invoice/1"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("https://api.whatsapp.com/send?text=hi"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("http://192.168.1.50:3002/"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("https://192.168.1.50:3001/"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("javascript:alert(1)"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("data:text/html,<script>alert(1)</script>"),
            server,
            false,
            false,
        ));
    }

    #[test]
    fn handles_blob_about_blank_and_tauri_local_assets() {
        let server = "http://192.168.1.50:3001";
        assert!(is_trusted_app_url(
            &u("blob:http://192.168.1.50:3001/550e8400-e29b-41d4-a716-446655440000"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("blob:https://evil.com/550e8400-e29b-41d4-a716-446655440000"),
            server,
            false,
            false,
        ));
        assert!(!is_trusted_app_url(
            &u("blob:null/550e8400-e29b-41d4-a716-446655440000"),
            server,
            false,
            false,
        ));

        assert!(is_trusted_app_url(&u("about:blank"), server, false, true));
        assert!(!is_trusted_app_url(&u("about:blank"), server, false, false));

        assert!(is_trusted_app_url(
            &u("tauri://localhost/setup.html"),
            "",
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("http://tauri.localhost/setup.html"),
            "",
            false,
            false,
        ));
        assert!(is_trusted_app_url(
            &u("https://tauri.localhost/setup.html"),
            "",
            false,
            false,
        ));
    }
}

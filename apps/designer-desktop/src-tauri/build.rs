fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "save_project_file",
                "open_project_file",
                "save_text_file_dialog",
                "read_autosave_draft",
                "write_autosave_draft",
                "native_nest_sheets",
                "native_export_dxf",
                "native_export_gcode",
                "toggle_fullscreen",
                "get_desktop_info",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}

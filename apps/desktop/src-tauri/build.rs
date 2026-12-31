/// App commands need a permission in capabilities/main.json, like plugin commands.
const COMMANDS: &[&str] = &[
    "sql_open",
    "sql",
    "sql_close",
    "save_file_begin",
    "save_file_write",
    "save_file_finish",
    "save_file_abort",
    "folder_pick",
    "folder_write",
    "folder_finish",
    "folder_abort",
    "system_fonts",
    "system_font_read",
    "update_check",
    "update_install",
    "update_restart",
    "update_open_page",
];

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("tauri-build failed");
}

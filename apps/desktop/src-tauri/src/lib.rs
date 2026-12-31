mod error;
mod files;
mod fonts;
mod sql;

use tauri::Manager;

/// A second launch focuses the window that is already open.
fn focus_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main(app)
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(sql::Database::default())
        .manage(files::Outputs::default())
        .manage(fonts::SystemFonts::default())
        .invoke_handler(tauri::generate_handler![
            sql::sql_open,
            sql::sql,
            sql::sql_close,
            files::save_file_begin,
            files::save_file_write,
            files::save_file_finish,
            files::save_file_abort,
            files::folder_pick,
            files::folder_write,
            files::folder_finish,
            files::folder_abort,
            fonts::system_fonts,
            fonts::system_font_read,
        ])
        .run(tauri::generate_context!())
        .expect("CertiNova could not start");
}

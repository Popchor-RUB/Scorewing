use crate::updates::require_main;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const LABEL: &str = "instrument-rules";

#[tauri::command]
pub async fn sync_instrument_rules(
    window: WebviewWindow,
    state: serde_json::Value,
    show: bool,
) -> Result<bool, String> {
    require_main(&window)?;
    let editor = if let Some(editor) = window.get_webview_window(LABEL) {
        editor
    } else {
        if !show {
            return Ok(false);
        }
        let script = format!("window.__SCOREWING_INSTRUMENT_RULES_STATE__ = {};", state);
        let editor = WebviewWindowBuilder::new(
            window.app_handle(),
            LABEL,
            WebviewUrl::App("index.html?instrument-rules".into()),
        )
        .title("Instrument Rules — ScoreWing")
        .inner_size(862.0, 640.0)
        .min_inner_size(724.0, 494.0)
        .visible(false)
        .center()
        .initialization_script(script)
        .build()
        .map_err(|error| error.to_string())?;
        #[cfg(not(target_os = "macos"))]
        let _ = editor.remove_menu();
        let app = window.app_handle().clone();
        editor.on_window_event(move |event| {
            if let WindowEvent::Destroyed = event {
                let _ = app.emit_to("main", "instrument-rules-closed", ());
            }
        });
        editor
    };
    editor
        .emit_to(LABEL, "instrument-rules-state", state)
        .map_err(|error| error.to_string())?;
    if show {
        editor.show().map_err(|error| error.to_string())?;
        if editor.is_minimized().map_err(|error| error.to_string())? {
            editor.unminimize().map_err(|error| error.to_string())?;
        }
        editor.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(true)
}

#[tauri::command]
pub fn instrument_rules_ready(window: WebviewWindow) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("Only the instrument rules window can request its state.".into());
    }
    window
        .emit_to("main", "instrument-rules-ready", ())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_instrument_rules(
    window: WebviewWindow,
    rules: serde_json::Value,
) -> Result<(), String> {
    if window.label() != LABEL {
        return Err("Only the instrument rules window can save rules.".into());
    }
    if !rules.is_array() {
        return Err("Instrument rules must be an array.".into());
    }
    window
        .emit_to("main", "instrument-rules-save", rules)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn close_instrument_rules(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" && window.label() != LABEL {
        return Err("Only the main or instrument rules window can close the editor.".into());
    }
    if let Some(editor) = window.get_webview_window(LABEL) {
        editor.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn close_on_main_destroyed(window: &tauri::Window, event: &WindowEvent) {
    if window.label() == "main" && matches!(event, WindowEvent::Destroyed) {
        if let Some(editor) = window.get_webview_window(LABEL) {
            let _ = editor.destroy();
        }
    }
}

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use base64::Engine as _;
use serde::Serialize;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder},
    Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const BRIDGE_SCRIPT: &str = include_str!("../tauri-bridge.js");
const SUPPORTED_EXTENSIONS: &[&str] = &["md", "markdown", "txt", "html", "htm"];
const MAX_IMAGE_BYTES: u64 = 10 * 1024 * 1024;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenedFile {
    file_path: String,
    /// Where the path led. It differs when the path is a link.
    target_path: String,
    name: String,
    content: String,
}

#[derive(Serialize)]
struct PendingOpen {
    file: Option<OpenedFile>,
    failed: bool,
}

#[derive(Default)]
struct DesktopBridgeState {
    open_file_listener_ready: AtomicBool,
    pending_open_file: Mutex<Option<OpenedFile>>,
    pending_open_failed: AtomicBool,
    /// Each opened path and the file on disk it led to. Saving goes only to that file.
    opened_documents: Mutex<HashMap<PathBuf, PathBuf>>,
    unsaved_state: Mutex<(u64, bool)>,
    unsaved_prompt_open: AtomicBool,
    quit_requested: AtomicBool,
}

struct ZoomLevel(Mutex<f64>);

fn read_supported_file(path: &Path) -> Option<OpenedFile> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();
    if !SUPPORTED_EXTENSIONS.contains(&extension.as_str()) {
        return None;
    }

    let target = fs::canonicalize(path).ok()?;
    if !fs::metadata(&target).ok()?.is_file() {
        return None;
    }
    Some(OpenedFile {
        file_path: path.to_string_lossy().into_owned(),
        name: path.file_name()?.to_string_lossy().into_owned(),
        content: fs::read_to_string(&target).ok()?,
        target_path: target.to_string_lossy().into_owned(),
    })
}

fn has_extension(path: &Path, extensions: &[&str]) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .is_some_and(|value| extensions.contains(&value.to_ascii_lowercase().as_str()))
}

/// Call once the file has been read or written.
fn remember_document(state: &DesktopBridgeState, path: &Path, target: PathBuf) {
    if has_extension(path, SUPPORTED_EXTENSIONS) {
        state
            .opened_documents
            .lock()
            .unwrap()
            .insert(path.to_path_buf(), target);
    }
}

/// Whether nothing is at this path any more, or None when it now leads to a different file.
fn still_leads_to(path: &Path, target: &Path) -> Result<Option<bool>, String> {
    match fs::canonicalize(path) {
        Ok(current) => Ok((current == target).then_some(false)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            let is_link =
                fs::symlink_metadata(path).is_ok_and(|info| info.file_type().is_symlink());
            let folder = path
                .parent()
                .and_then(|parent| fs::canonicalize(parent).ok());
            let same_name = match (path.file_name(), target.file_name()) {
                (Some(name), Some(old)) => {
                    name.to_string_lossy().to_lowercase() == old.to_string_lossy().to_lowercase()
                }
                _ => false,
            };
            let same_place = !is_link && same_name && folder.as_deref() == target.parent();
            Ok(same_place.then_some(true))
        }
        Err(error) => Err(error.to_string()),
    }
}

/// Saves to the file that was opened: "saved", "conflict" with the text on disk when it changed, or
/// "moved" when the path now leads to a different file.
fn save_opened_document(
    state: &DesktopBridgeState,
    path: &Path,
    content: &str,
    expected: Option<&str>,
    force: bool,
) -> Result<(&'static str, Option<String>), String> {
    let target = state.opened_documents.lock().unwrap().get(path).cloned();
    let Some(target) = target.filter(|target| has_extension(target, &["md", "markdown"])) else {
        return Err("The file must be opened or saved in Plainhand first".into());
    };
    let Some(missing) = still_leads_to(path, &target)? else {
        return Ok(("moved", None));
    };
    if !force {
        let expected = expected.ok_or_else(|| "Expected file content must be text".to_string())?;
        let on_disk = if missing {
            None
        } else {
            read_on_disk(&target)?
        };
        if on_disk.as_deref() != Some(expected) {
            return Ok(("conflict", on_disk));
        }
    }
    fs::write(&target, content).map_err(|error| error.to_string())?;
    Ok(("saved", None))
}

fn resolve_relative_path(
    state: &DesktopBridgeState,
    base_file_path: &str,
    reference: &str,
) -> Result<PathBuf, String> {
    let base = Path::new(base_file_path);
    if !state.opened_documents.lock().unwrap().contains_key(base) {
        return Err("Open the document in Plainhand before following local links".into());
    }
    let raw_path = reference.trim().split(['?', '#']).next().unwrap_or("");
    let relative = percent_encoding::percent_decode_str(raw_path)
        .decode_utf8()
        .map_err(|_| "Invalid local link".to_string())?;
    let first_segment = relative.split('/').next().unwrap_or("");
    if relative.is_empty()
        || Path::new(relative.as_ref()).is_absolute()
        || relative.contains('\\')
        || relative.contains('\0')
        || first_segment.contains(':')
    {
        return Err("Only relative local links are supported".into());
    }
    let parent = base
        .parent()
        .ok_or_else(|| "Document has no parent folder".to_string())?;
    fs::canonicalize(parent.join(relative.as_ref())).map_err(|error| error.to_string())
}

fn image_mime_type(path: &Path, data: &[u8]) -> Result<&'static str, String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match extension.as_str() {
        "png" if data.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) => "image/png",
        "jpg" | "jpeg" if data.starts_with(&[255, 216, 255]) => "image/jpeg",
        "gif" if data.starts_with(b"GIF87a") || data.starts_with(b"GIF89a") => "image/gif",
        "webp" if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") => "image/webp",
        _ => return Err("Only PNG, JPEG, GIF, and WebP images are supported".into()),
    };
    Ok(mime)
}

/// None when the file is gone.
fn read_on_disk(path: &Path) -> Result<Option<String>, String> {
    match fs::read_to_string(path) {
        Ok(on_disk) => Ok(Some(on_disk)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

fn needs_unsaved_prompt(state: &DesktopBridgeState) -> bool {
    state.unsaved_state.lock().unwrap().1
}

fn update_unsaved_state(state: &DesktopBridgeState, needs_prompt: bool, revision: u64) {
    let mut status = state.unsaved_state.lock().unwrap();
    if revision > status.0 {
        *status = (revision, needs_prompt);
    }
}

fn prompt_to_discard(app: tauri::AppHandle, on_discard: impl FnOnce() + Send + 'static) {
    let state = app.state::<DesktopBridgeState>();
    if state.unsaved_prompt_open.swap(true, Ordering::AcqRel) {
        return;
    }
    let callback_app = app.clone();
    app.dialog()
        .message("Your edits have not been saved.")
        .title("Discard unsaved changes?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Discard Changes".into(),
            "Cancel".into(),
        ))
        .show(move |discard| {
            let state = callback_app.state::<DesktopBridgeState>();
            state.unsaved_prompt_open.store(false, Ordering::Release);
            if discard {
                state.unsaved_state.lock().unwrap().1 = false;
                if state.quit_requested.swap(false, Ordering::AcqRel) {
                    callback_app.exit(0);
                } else {
                    on_discard();
                }
            } else {
                state.quit_requested.store(false, Ordering::Release);
            }
        });
}

fn queue_open_file(app: &tauri::AppHandle, path: PathBuf) {
    let state = app.state::<DesktopBridgeState>();
    let is_listening = || state.open_file_listener_ready.load(Ordering::Acquire);
    let Some(file) = read_supported_file(&path) else {
        if !is_listening() || app.emit_to("main", "open-file-failed", ()).is_err() {
            state.pending_open_failed.store(true, Ordering::Release);
        }
        return;
    };

    remember_document(&state, &path, PathBuf::from(&file.target_path));
    if !is_listening() || app.emit_to("main", "open-file", &file).is_err() {
        *state.pending_open_file.lock().unwrap() = Some(file);
    }
}

#[tauri::command]
fn take_pending_open_file(state: tauri::State<'_, DesktopBridgeState>) -> PendingOpen {
    state
        .open_file_listener_ready
        .store(true, Ordering::Release);
    PendingOpen {
        file: state.pending_open_file.lock().unwrap().take(),
        failed: state.pending_open_failed.swap(false, Ordering::AcqRel),
    }
}

#[tauri::command]
fn set_unsaved_state(
    state: tauri::State<'_, DesktopBridgeState>,
    needs_prompt: bool,
    revision: u64,
) {
    update_unsaved_state(&state, needs_prompt, revision);
}

#[tauri::command]
fn open_document(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopBridgeState>,
) -> Result<Option<OpenedFile>, String> {
    let file = app
        .dialog()
        .file()
        .add_filter("Supported Documents", SUPPORTED_EXTENSIONS)
        .blocking_pick_file();
    let Some(path) = file else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    let opened =
        read_supported_file(&path).ok_or_else(|| "Could not open this document".to_string())?;
    remember_document(&state, &path, PathBuf::from(&opened.target_path));
    Ok(Some(opened))
}

#[tauri::command]
fn save_document_as(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopBridgeState>,
    default_path: String,
    content: String,
) -> Result<Option<String>, String> {
    let requested_path = Path::new(&default_path);
    let file_name = requested_path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("untitled.md");
    let mut dialog = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown"])
        .set_file_name(file_name);
    if requested_path.is_absolute() {
        if let Some(directory) = requested_path.parent() {
            dialog = dialog.set_directory(directory);
        }
    }
    let Some(path) = dialog.blocking_save_file() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    fs::write(&path, content).map_err(|error| error.to_string())?;
    let target = fs::canonicalize(&path).map_err(|error| error.to_string())?;
    remember_document(&state, &path, target);
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn write_document(
    state: tauri::State<'_, DesktopBridgeState>,
    file_path: String,
    content: String,
    expected_content: Option<String>,
    force: bool,
) -> Result<(&'static str, Option<String>), String> {
    save_opened_document(
        &state,
        Path::new(&file_path),
        &content,
        expected_content.as_deref(),
        force,
    )
}

#[tauri::command]
fn open_relative_file(
    state: tauri::State<'_, DesktopBridgeState>,
    base_file_path: String,
    href: String,
) -> Result<OpenedFile, String> {
    let path = resolve_relative_path(&state, &base_file_path, &href)?;
    let opened = read_supported_file(&path)
        .ok_or_else(|| "Only Markdown, text, and HTML documents can be opened".to_string())?;
    remember_document(&state, &path, PathBuf::from(&opened.target_path));
    Ok(opened)
}

#[tauri::command]
fn read_relative_image(
    state: tauri::State<'_, DesktopBridgeState>,
    base_file_path: String,
    src: String,
) -> Result<String, String> {
    let path = resolve_relative_path(&state, &base_file_path, &src)?;
    let info = fs::metadata(&path).map_err(|error| error.to_string())?;
    if !info.is_file() || info.len() > MAX_IMAGE_BYTES {
        return Err("Image must be a file under 10 MiB".into());
    }
    let data = fs::read(&path).map_err(|error| error.to_string())?;
    if data.len() as u64 > MAX_IMAGE_BYTES {
        return Err("Image must be under 10 MiB".into());
    }
    let mime = image_mime_type(&path, &data)?;
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(data)
    ))
}

fn build_menu(app: &tauri::App) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let settings = MenuItemBuilder::with_id("open-settings", "Settings…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let new_document = MenuItemBuilder::with_id("new-document", "New")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let open_document = MenuItemBuilder::with_id("open-document", "Open…")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;
    let save_output = MenuItemBuilder::with_id("save-output", "Save")
        .accelerator("CmdOrCtrl+S")
        .build(app)?;
    let save_as = MenuItemBuilder::with_id("save-as", "Save As…")
        .accelerator("CmdOrCtrl+Shift+S")
        .build(app)?;
    let replace = MenuItemBuilder::with_id("replace", "Find and Replace…")
        .accelerator("Alt+CmdOrCtrl+F")
        .build(app)?;
    let paste_match_style = MenuItemBuilder::with_id("paste-match-style", "Paste and Match Style")
        .accelerator("CmdOrCtrl+Shift+V")
        .build(app)?;
    let delete = MenuItemBuilder::with_id("delete", "Delete").build(app)?;
    let find = MenuItemBuilder::with_id("find", "Find…")
        .accelerator("CmdOrCtrl+F")
        .build(app)?;
    let find_next = MenuItemBuilder::with_id("find-next", "Find Next")
        .accelerator("CmdOrCtrl+G")
        .build(app)?;
    let find_previous = MenuItemBuilder::with_id("find-previous", "Find Previous")
        .accelerator("CmdOrCtrl+Shift+G")
        .build(app)?;
    let bold = MenuItemBuilder::with_id("format-bold", "Bold")
        .accelerator("CmdOrCtrl+B")
        .build(app)?;
    let italic = MenuItemBuilder::with_id("format-italic", "Italic")
        .accelerator("CmdOrCtrl+I")
        .build(app)?;
    let underline = MenuItemBuilder::with_id("format-underline", "Underline")
        .accelerator("CmdOrCtrl+U")
        .build(app)?;
    let link = MenuItemBuilder::with_id("format-link", "Insert Link…")
        .accelerator("CmdOrCtrl+K")
        .build(app)?;
    let code = MenuItemBuilder::with_id("format-code", "Inline Code")
        .accelerator("CmdOrCtrl+Alt+C")
        .build(app)?;
    let fenced_code = MenuItemBuilder::with_id("format-fencedCode", "Code Block")
        .accelerator("CmdOrCtrl+Shift+K")
        .build(app)?;
    let strike = MenuItemBuilder::with_id("format-strike", "Strikethrough")
        .accelerator("CmdOrCtrl+Shift+X")
        .build(app)?;
    let h1 = MenuItemBuilder::with_id("format-h1", "Heading 1")
        .accelerator("CmdOrCtrl+Alt+1")
        .build(app)?;
    let h2 = MenuItemBuilder::with_id("format-h2", "Heading 2")
        .accelerator("CmdOrCtrl+Alt+2")
        .build(app)?;
    let h3 = MenuItemBuilder::with_id("format-h3", "Heading 3")
        .accelerator("CmdOrCtrl+Alt+3")
        .build(app)?;
    let h4 = MenuItemBuilder::with_id("format-h4", "Heading 4")
        .accelerator("CmdOrCtrl+Alt+4")
        .build(app)?;
    let h5 = MenuItemBuilder::with_id("format-h5", "Heading 5")
        .accelerator("CmdOrCtrl+Alt+5")
        .build(app)?;
    let h6 = MenuItemBuilder::with_id("format-h6", "Heading 6")
        .accelerator("CmdOrCtrl+Alt+6")
        .build(app)?;
    let paragraph = MenuItemBuilder::with_id("format-paragraph", "Paragraph")
        .accelerator("CmdOrCtrl+Alt+0")
        .build(app)?;
    let ordered_list = MenuItemBuilder::with_id("format-orderedList", "Numbered List")
        .accelerator("CmdOrCtrl+Shift+7")
        .build(app)?;
    let bullet_list = MenuItemBuilder::with_id("format-bulletList", "Bulleted List")
        .accelerator("CmdOrCtrl+Shift+8")
        .build(app)?;
    let task_list = MenuItemBuilder::with_id("format-taskList", "Task List")
        .accelerator("CmdOrCtrl+Shift+9")
        .build(app)?;
    let blockquote = MenuItemBuilder::with_id("format-blockquote", "Blockquote").build(app)?;
    let image = MenuItemBuilder::with_id("format-image", "Insert Image…").build(app)?;
    let table = MenuItemBuilder::with_id("format-table", "Insert Table").build(app)?;
    let rule = MenuItemBuilder::with_id("format-rule", "Insert Divider").build(app)?;
    let copy_formatted = MenuItemBuilder::with_id("copy-formatted", "Copy Formatted").build(app)?;
    let jump_heading = MenuItemBuilder::with_id("jump-heading", "Jump to Heading…")
        .accelerator("CmdOrCtrl+Shift+O")
        .build(app)?;
    let toggle_reader = MenuItemBuilder::with_id("toggle-reader", "Toggle Reader View")
        .accelerator("CmdOrCtrl+E")
        .build(app)?;
    let print_document = MenuItemBuilder::with_id("print-document", "Print Document…")
        .accelerator("CmdOrCtrl+P")
        .build(app)?;
    let show_shortcuts = MenuItemBuilder::with_id("show-shortcuts", "Keyboard Shortcuts…")
        .accelerator("CmdOrCtrl+/")
        .build(app)?;
    #[cfg(debug_assertions)]
    let toggle_devtools = MenuItemBuilder::with_id("toggle-devtools", "Toggle Developer Tools")
        .accelerator("Alt+CmdOrCtrl+I")
        .build(app)?;
    let reset_zoom = MenuItemBuilder::with_id("reset-zoom", "Actual Size")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;
    let zoom_in = MenuItemBuilder::with_id("zoom-in", "Zoom In")
        .accelerator("CmdOrCtrl+=")
        .build(app)?;
    let zoom_out = MenuItemBuilder::with_id("zoom-out", "Zoom Out")
        .accelerator("CmdOrCtrl+-")
        .build(app)?;

    let app_menu = SubmenuBuilder::new(app, "Plainhand")
        .about(None)
        .separator()
        .item(&settings)
        .separator()
        .services()
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .quit()
        .build()?;
    let file_menu = SubmenuBuilder::new(app, "File")
        .item(&new_document)
        .item(&open_document)
        .separator()
        .item(&save_output)
        .item(&save_as)
        .separator()
        .item(&print_document)
        .build()?;
    let find_menu = SubmenuBuilder::new(app, "Find")
        .item(&find)
        .item(&replace)
        .item(&find_next)
        .item(&find_previous)
        .build()?;
    let format_menu = SubmenuBuilder::new(app, "Format")
        .item(&bold)
        .item(&italic)
        .item(&underline)
        .item(&link)
        .item(&code)
        .item(&fenced_code)
        .item(&strike)
        .separator()
        .item(&h1)
        .item(&h2)
        .item(&h3)
        .item(&h4)
        .item(&h5)
        .item(&h6)
        .item(&paragraph)
        .separator()
        .item(&ordered_list)
        .item(&bullet_list)
        .item(&task_list)
        .item(&blockquote)
        .separator()
        .item(&image)
        .item(&table)
        .item(&rule)
        .separator()
        .item(&copy_formatted)
        .build()?;
    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .item(&paste_match_style)
        .item(&delete)
        .select_all()
        .separator()
        .item(&find_menu)
        .build()?;
    let view_menu_builder = SubmenuBuilder::new(app, "View")
        .item(&jump_heading)
        .item(&toggle_reader)
        .separator();
    #[cfg(debug_assertions)]
    let view_menu_builder = view_menu_builder.item(&toggle_devtools).separator();
    let view_menu = view_menu_builder
        .item(&reset_zoom)
        .item(&zoom_in)
        .item(&zoom_out)
        .separator()
        .fullscreen()
        .build()?;
    let window_menu = SubmenuBuilder::new(app, "Window")
        .minimize()
        .maximize_with_text("Zoom")
        .separator()
        .bring_all_to_front()
        .build()?;
    let help_menu = SubmenuBuilder::new(app, "Help")
        .item(&show_shortcuts)
        .build()?;

    MenuBuilder::new(app)
        .items(&[
            &app_menu,
            &file_menu,
            &edit_menu,
            &format_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ])
        .build()
}

fn handle_menu_event(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    match event.id().0.as_str() {
        action @ ("open-settings" | "new-document" | "open-document" | "save-output"
        | "save-as" | "find" | "replace" | "find-next" | "find-previous"
        | "format-bold" | "format-italic" | "format-link" | "format-code"
        | "format-fencedCode" | "format-strike" | "format-h1" | "format-h2"
        | "format-h3" | "format-h4" | "format-h5" | "format-h6" | "format-paragraph"
        | "format-orderedList" | "format-bulletList" | "format-taskList"
        | "format-blockquote" | "format-underline" | "format-image" | "format-table"
        | "format-rule" | "jump-heading" | "toggle-reader" | "print-document"
        | "show-shortcuts" | "copy-formatted") => {
            let _ = window.emit("menu-action", action);
        }
        #[cfg(debug_assertions)]
        "toggle-devtools" => {
            if window.is_devtools_open() {
                window.close_devtools();
            } else {
                window.open_devtools();
            }
        }
        "reset-zoom" => {
            *app.state::<ZoomLevel>().0.lock().unwrap() = 1.0;
            let _ = window.set_zoom(1.0);
        }
        "zoom-in" => {
            let state = app.state::<ZoomLevel>();
            let mut zoom = state.0.lock().unwrap();
            *zoom = (*zoom + 0.2).min(5.0);
            let _ = window.set_zoom(*zoom);
        }
        "zoom-out" => {
            let state = app.state::<ZoomLevel>();
            let mut zoom = state.0.lock().unwrap();
            *zoom = (*zoom - 0.2).max(0.2);
            let _ = window.set_zoom(*zoom);
        }
        "paste-match-style" => {
            let _ = window.eval("navigator.clipboard.readText().then(text => document.execCommand('insertText', false, text))");
        }
        "delete" => {
            let _ = window.eval("document.execCommand('delete')");
        }
        _ => {}
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(DesktopBridgeState::default())
        .manage(ZoomLevel(Mutex::new(1.0)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_deep_link::init())
        .invoke_handler(tauri::generate_handler![
            take_pending_open_file,
            open_document,
            save_document_as,
            write_document,
            open_relative_file,
            read_relative_image,
            set_unsaved_state
        ])
        .setup(|app| {
            app.set_menu(build_menu(app)?)?;

            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Plainhand")
                .inner_size(1440.0, 960.0)
                .min_inner_size(720.0, 560.0)
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .transparent(true)
                .traffic_light_position(tauri::LogicalPosition::new(18.0, 20.0))
                .initialization_script(BRIDGE_SCRIPT)
                .build()?;

            if let Some(urls) = app.deep_link().get_current()? {
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        queue_open_file(app.handle(), path);
                    }
                }
            }

            let app_handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    if let Ok(path) = url.to_file_path() {
                        queue_open_file(&app_handle, path);
                    }
                }
            });

            Ok(())
        })
        .on_menu_event(handle_menu_event)
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            // The window takes file drops before the page can see them.
            if let tauri::WindowEvent::DragDrop(drag) = event {
                let app = window.app_handle();
                let over =
                    matches!(drag, tauri::DragDropEvent::Enter { paths, .. } if !paths.is_empty());
                if !matches!(drag, tauri::DragDropEvent::Over { .. }) {
                    let _ = app.emit_to("main", "file-drag", over);
                }
                if let tauri::DragDropEvent::Drop { paths, .. } = drag {
                    if let Some(path) = paths.first() {
                        queue_open_file(app, path.clone());
                    }
                }
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                if needs_unsaved_prompt(&app.state::<DesktopBridgeState>()) {
                    api.prevent_close();
                    let target_window = window.clone();
                    prompt_to_discard(app.clone(), move || {
                        let _ = target_window.close();
                    });
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building Plainhand")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                let state = app.state::<DesktopBridgeState>();
                if needs_unsaved_prompt(&state) {
                    api.prevent_exit();
                    state.quit_requested.store(true, Ordering::Release);
                    let handle = app.clone();
                    prompt_to_discard(handle.clone(), move || handle.exit(0));
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_folder() -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let folder =
            std::env::temp_dir().join(format!("plainhand-native-{}-{nonce}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn relative_links_need_an_opened_base_and_resolve_parent_paths() {
        let folder = test_folder();
        let docs = folder.join("docs");
        let assets = folder.join("assets");
        fs::create_dir_all(&docs).unwrap();
        fs::create_dir_all(&assets).unwrap();
        let base = docs.join("note.md");
        let image = assets.join("figure.png");
        fs::write(&base, "# Note").unwrap();
        fs::write(&image, [137, 80, 78, 71, 13, 10, 26, 10]).unwrap();
        let state = DesktopBridgeState::default();
        let base_text = base.to_str().unwrap();
        assert!(resolve_relative_path(&state, base_text, "../assets/figure.png").is_err());
        remember_document(&state, &base, fs::canonicalize(&base).unwrap());
        assert_eq!(
            resolve_relative_path(&state, base_text, "../assets/figure.png?size=2#top").unwrap(),
            fs::canonicalize(&image).unwrap()
        );
        assert!(resolve_relative_path(&state, base_text, "/etc/passwd").is_err());
        assert!(resolve_relative_path(&state, base_text, "file:///etc/passwd").is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn direct_save_detects_changes_and_deleted_files() {
        let folder = test_folder();
        let file = folder.join("note.md");
        fs::write(&file, "original").unwrap();
        assert_eq!(read_on_disk(&file).unwrap().as_deref(), Some("original"));
        fs::remove_file(&file).unwrap();
        assert_eq!(read_on_disk(&file).unwrap(), None);
        fs::remove_dir_all(folder).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn saving_never_follows_a_link_to_another_file() {
        use std::os::unix::fs::symlink;
        let folder = test_folder();
        let [note, other, plain, link] =
            ["note.md", "other.md", "settings", "link.md"].map(|name| folder.join(name));
        fs::write(&note, "note").unwrap();
        fs::write(&other, "other").unwrap();
        fs::write(&plain, "plain").unwrap();
        let state = DesktopBridgeState::default();
        let open = |path: &Path| {
            let file = read_supported_file(path).unwrap();
            remember_document(&state, path, PathBuf::from(&file.target_path));
            file
        };
        let save = |force| save_opened_document(&state, &link, "edited", Some("note"), force);
        assert!(save(false).is_err());

        symlink(&note, &link).unwrap();
        assert_eq!(open(&link).content, "note");
        assert_eq!(save(false).unwrap().0, "saved");
        assert_eq!(fs::read_to_string(&note).unwrap(), "edited");
        assert!(fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink());
        assert_eq!(
            save(false).unwrap(),
            ("conflict", Some("edited".to_string()))
        );

        // Pointed at another file, or at nothing: never written, even when asked to overwrite.
        for target in [&other, &folder.join("gone.md")] {
            fs::remove_file(&link).unwrap();
            symlink(target, &link).unwrap();
            assert_eq!(save(true).unwrap().0, "moved");
        }
        assert_eq!(fs::read_to_string(&other).unwrap(), "other");
        assert!(!folder.join("gone.md").exists());

        // A Markdown name that leads to something else can be read but not saved in place.
        fs::remove_file(&link).unwrap();
        symlink(&plain, &link).unwrap();
        assert_eq!(open(&link).content, "plain");
        assert!(save(true).is_err());

        // A deleted file can be written again where it was.
        open(&other);
        fs::remove_file(&other).unwrap();
        let again = |force| save_opened_document(&state, &other, "back", Some("other"), force);
        assert_eq!(again(false).unwrap(), ("conflict", None));
        assert_eq!(again(true).unwrap().0, "saved");

        fs::create_dir(folder.join("folder.md")).unwrap();
        assert!(read_supported_file(&folder.join("folder.md")).is_none());
        fs::remove_dir_all(folder).unwrap();
    }

    /// The page reads these exact shapes in tauri-bridge.js.
    #[test]
    fn answers_keep_the_shape_the_page_reads() {
        use tauri::ipc::{InvokeResponseBody, IpcResponse};
        let json = |body: InvokeResponseBody| match body {
            InvokeResponseBody::Json(text) => text,
            _ => panic!("expected JSON"),
        };
        let folder = test_folder();
        let note = folder.join("note.md");
        fs::write(&note, "note").unwrap();
        let state = DesktopBridgeState::default();
        let file = read_supported_file(&note).unwrap();
        remember_document(&state, &note, PathBuf::from(&file.target_path));
        let save = |expected| save_opened_document(&state, &note, "new", Some(expected), false);
        assert_eq!(
            json(save("old").unwrap().body().unwrap()),
            r#"["conflict","note"]"#
        );
        assert_eq!(
            json(save("note").unwrap().body().unwrap()),
            r#"["saved",null]"#
        );
        let pending = PendingOpen {
            file: Some(file),
            failed: true,
        };
        let text = json(pending.body().unwrap());
        for part in [
            r#"{"file":{"filePath":"#,
            r#""targetPath":"#,
            r#""failed":true"#,
        ] {
            assert!(text.contains(part), "{part} in {text}");
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn image_type_requires_a_raster_signature() {
        assert_eq!(
            image_mime_type(Path::new("figure.png"), &[137, 80, 78, 71, 13, 10, 26, 10]).unwrap(),
            "image/png"
        );
        assert!(image_mime_type(Path::new("figure.png"), b"<svg></svg>").is_err());
        assert!(
            image_mime_type(Path::new("figure.svg"), &[137, 80, 78, 71, 13, 10, 26, 10]).is_err()
        );
    }

    #[test]
    fn stale_unsaved_updates_cannot_clear_a_newer_dirty_state() {
        let state = DesktopBridgeState::default();
        update_unsaved_state(&state, true, 12);
        update_unsaved_state(&state, false, 11);
        assert!(needs_unsaved_prompt(&state));
        update_unsaved_state(&state, false, 13);
        assert!(!needs_unsaved_prompt(&state));
    }
}

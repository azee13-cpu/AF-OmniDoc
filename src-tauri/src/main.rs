// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use tauri::{ipc::InvokeBody, Manager};

/// Keep only a plain file name: no folders, no characters Windows or macOS reject.
fn safe_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = base
        .chars()
        .map(|c| if c.is_control() || "<>:\"|?*".contains(c) { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    if cleaned.is_empty() { "download".into() } else { cleaned }
}

/// "report.pdf" -> "report (1).pdf" if it already exists.
fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    (1..10_000)
        .map(|n| dir.join(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

/// Saves bytes sent from the page into the user's Downloads folder,
/// exactly as a browser download would. Returns the saved file name.
#[tauri::command]
async fn save_file(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected file bytes".into());
    };
    let raw_name = request
        .headers()
        .get("x-file-name")
        .and_then(|v| v.to_str().ok())
        .map(|s| percent_decode(s))
        .unwrap_or_else(|| "download".into());
    let ask = request.headers().get("x-ask").map(|v| v == "1").unwrap_or(false);
    if ask {
        use tauri_plugin_dialog::DialogExt;
        let mut dlg = app.dialog().file().set_file_name(safe_name(&raw_name));
        if let Ok(d) = app.path().download_dir() { dlg = dlg.set_directory(d); }
        let Some(fp) = dlg.blocking_save_file() else { return Err("cancelled".into()) };
        let path = fp.into_path().map_err(|e| e.to_string())?;
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        return Ok(path.display().to_string());
    }
    // Downloads folder; fall back to ~/Downloads if the system doesn't report one.
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Downloads")))
        .map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = unique_path(&dir, &safe_name(&raw_name));
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.file_name().unwrap_or_default().to_string_lossy().into_owned())
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}


/// Folders where the operating system keeps installed fonts.
fn font_roots(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = Vec::new();
    let home = app.path().home_dir().ok();
    if cfg!(target_os = "macos") {
        v.push("/System/Library/Fonts".into());
        v.push("/Library/Fonts".into());
        if let Some(h) = &home { v.push(h.join("Library/Fonts")); }
    } else if cfg!(target_os = "windows") {
        let win = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into());
        v.push(PathBuf::from(win).join("Fonts"));
        if let Ok(l) = std::env::var("LOCALAPPDATA") { v.push(PathBuf::from(l).join("Microsoft\\Windows\\Fonts")); }
    } else {
        v.push("/usr/share/fonts".into());
        if let Some(h) = &home { v.push(h.join(".fonts")); v.push(h.join(".local/share/fonts")); }
    }
    v.into_iter().filter(|p| p.is_dir()).collect()
}

fn is_font_file(p: &Path) -> bool {
    matches!(p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("ttf") | Some("otf"))
}

fn walk(dir: &Path, depth: u8, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() { if depth < 4 { walk(&p, depth + 1, out); } }
        else if is_font_file(&p) { out.push(p); }
    }
}

#[derive(serde::Serialize)]
struct FontInfo { path: String, family: String, style: String }

/// Lists installed .ttf/.otf fonts (family and style only). Fonts whose licence
/// forbids embedding are left out. Font collections (.ttc) are not offered.
#[tauri::command]
async fn list_fonts(app: tauri::AppHandle) -> Result<Vec<FontInfo>, String> {
    let mut files = Vec::new();
    for r in font_roots(&app) { walk(&r, 0, &mut files); }
    let mut out = Vec::new();
    for p in files {
        let Ok(md) = std::fs::metadata(&p) else { continue };
        if md.len() > 25_000_000 { continue; }
        let Ok(data) = std::fs::read(&p) else { continue };
        let Ok(face) = ttf_parser::Face::parse(&data, 0) else { continue };
        if matches!(face.permissions(), Some(ttf_parser::Permissions::Restricted) | Some(ttf_parser::Permissions::PreviewAndPrint)) { continue; }
        let pick = |ids: [u16; 2]| -> Option<String> {
            for id in ids {
                if let Some(n) = face.names().into_iter().find(|n| n.name_id == id && n.is_unicode()) {
                    if let Some(s) = n.to_string() { if !s.trim().is_empty() { return Some(s); } }
                }
            }
            None
        };
        let Some(family) = pick([16, 1]) else { continue };
        let style = pick([17, 2]).unwrap_or_default();
        out.push(FontInfo { path: p.display().to_string(), family, style });
    }
    Ok(out)
}

/// Returns the bytes of one installed font. Only files inside the system font folders can be read.
#[tauri::command]
async fn read_font(app: tauri::AppHandle, path: String) -> Result<tauri::ipc::Response, String> {
    let p = std::fs::canonicalize(&path).map_err(|e| e.to_string())?;
    if !is_font_file(&p) { return Err("not a font file".into()); }
    let ok = font_roots(&app).iter().filter_map(|r| std::fs::canonicalize(r).ok()).any(|r| p.starts_with(r));
    if !ok { return Err("not in a font folder".into()); }
    let data = std::fs::read(&p).map_err(|e| e.to_string())?;
    Ok(tauri::ipc::Response::new(data))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_file, list_fonts, read_font])
        .run(tauri::generate_context!())
        .expect("error while running AF OmniDoc");
}

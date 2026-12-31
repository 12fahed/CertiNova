//! Fonts installed on the computer. The page lists them and asks for one face's bytes, which it
//! stores in the project like an uploaded font. Faces inside a collection (.ttc, .otc) are cut
//! out into a font file of their own.

use crate::error::{CommandError, CommandResult};
use serde::Serialize;
use std::path::PathBuf;
use std::sync::OnceLock;
use tauri::ipc::Response;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledFont {
    /// Stable while the app runs; pass it to `system_font_read`.
    id: u32,
    family: String,
    /// "Bold Italic", or "Regular".
    style: String,
    /// What the person reads, e.g. "Noto Sans Bold".
    label: String,
    from_collection: bool,
}

struct Face {
    font: InstalledFont,
    path: PathBuf,
    index: u32,
}

#[derive(Default)]
pub struct SystemFonts {
    faces: OnceLock<Vec<Face>>,
}

impl SystemFonts {
    /// Scans the system font folders once (fontconfig's list on Linux).
    fn faces(&self) -> &[Face] {
        self.faces.get_or_init(|| {
            let mut db = fontdb::Database::new();
            db.load_system_fonts();
            collect(db.faces())
        })
    }
}

fn weight_name(weight: u16) -> &'static str {
    match weight {
        0..=149 => "Thin",
        150..=249 => "ExtraLight",
        250..=349 => "Light",
        350..=449 => "",
        450..=549 => "Medium",
        550..=649 => "SemiBold",
        650..=749 => "Bold",
        750..=849 => "ExtraBold",
        _ => "Black",
    }
}

fn style_name(info: &fontdb::FaceInfo) -> String {
    let slant = match info.style {
        fontdb::Style::Normal => "",
        fontdb::Style::Italic => "Italic",
        fontdb::Style::Oblique => "Oblique",
    };
    let words: Vec<&str> = [weight_name(info.weight.0), slant]
        .into_iter()
        .filter(|word| !word.is_empty())
        .collect();
    if words.is_empty() {
        "Regular".into()
    } else {
        words.join(" ")
    }
}

/// One entry per family and style, sorted by name. Faces without a file are skipped.
fn collect<'a>(faces: impl Iterator<Item = &'a fontdb::FaceInfo>) -> Vec<Face> {
    let mut out: Vec<Face> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut infos: Vec<&fontdb::FaceInfo> = faces.collect();
    infos.sort_by_key(|info| {
        (
            info.families.first().map(|f| f.0.to_lowercase()),
            info.weight.0,
        )
    });
    for info in infos {
        let fontdb::Source::File(path) = &info.source else {
            continue;
        };
        let Some((family, _)) = info.families.first() else {
            continue;
        };
        let style = style_name(info);
        let label = if style == "Regular" {
            family.clone()
        } else {
            format!("{family} {style}")
        };
        if !seen.insert(label.to_lowercase()) {
            continue;
        }
        out.push(Face {
            font: InstalledFont {
                id: out.len() as u32,
                family: family.clone(),
                style,
                label,
                from_collection: is_collection(path),
            },
            path: path.clone(),
            index: info.index,
        });
    }
    out
}

fn is_collection(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("ttc") || e.eq_ignore_ascii_case("otc"))
}

fn be16(bytes: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?))
}

fn be32(bytes: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?))
}

/// The bytes of one face: the file itself, or for a collection a new font file with the
/// face's tables. Tables keep their checksums.
pub fn face_bytes(file: Vec<u8>, index: u32) -> Option<Vec<u8>> {
    if file.get(0..4) != Some(b"ttcf") {
        return Some(file);
    }
    let count = be32(&file, 8)?;
    if index >= count {
        return None;
    }
    let start = be32(&file, 12 + 4 * index as usize)? as usize;
    let tables = be16(&file, start + 4)? as usize;
    let header = 12 + 16 * tables;
    let mut out = Vec::with_capacity(file.len() / count as usize);
    out.extend_from_slice(file.get(start..start + 12)?);
    out.resize(header, 0);
    for i in 0..tables {
        let record = start + 12 + 16 * i;
        let offset = be32(&file, record + 8)? as usize;
        let length = be32(&file, record + 12)? as usize;
        let data = file.get(offset..offset.checked_add(length)?)?;
        let at = out.len();
        let entry = 12 + 16 * i;
        out[entry..entry + 8].copy_from_slice(file.get(record..record + 8)?);
        out[entry + 8..entry + 12].copy_from_slice(&u32::try_from(at).ok()?.to_be_bytes());
        out[entry + 12..entry + 16].copy_from_slice(&(length as u32).to_be_bytes());
        out.extend_from_slice(data);
        out.resize(out.len().div_ceil(4) * 4, 0);
    }
    Some(out)
}

#[tauri::command(async)]
pub fn system_fonts(fonts: tauri::State<'_, SystemFonts>) -> Vec<InstalledFont> {
    fonts.faces().iter().map(|face| face.font.clone()).collect()
}

#[tauri::command(async)]
pub fn system_font_read(fonts: tauri::State<'_, SystemFonts>, id: u32) -> CommandResult<Response> {
    let face = fonts
        .faces()
        .get(id as usize)
        .ok_or_else(|| CommandError::invalid("Unknown font"))?;
    let bytes = face_bytes(std::fs::read(&face.path)?, face.index)
        .ok_or_else(|| CommandError::invalid("The font file is damaged"))?;
    Ok(Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny sfnt with the given tables (tag, data).
    fn sfnt(tables: &[(&[u8; 4], &[u8])]) -> Vec<u8> {
        let mut out = vec![0, 1, 0, 0];
        out.extend_from_slice(&(tables.len() as u16).to_be_bytes());
        out.extend_from_slice(&[0; 6]);
        let mut data = Vec::new();
        let base = 12 + 16 * tables.len();
        for (tag, bytes) in tables {
            out.extend_from_slice(*tag);
            out.extend_from_slice(&[0; 4]);
            out.extend_from_slice(&((base + data.len()) as u32).to_be_bytes());
            out.extend_from_slice(&(bytes.len() as u32).to_be_bytes());
            data.extend_from_slice(bytes);
            data.resize(data.len().div_ceil(4) * 4, 0);
        }
        out.extend(data);
        out
    }

    /// The table data of an sfnt, by tag.
    fn tables(font: &[u8]) -> Vec<(Vec<u8>, Vec<u8>)> {
        let count = be16(font, 4).unwrap() as usize;
        (0..count)
            .map(|i| {
                let record = 12 + 16 * i;
                let offset = be32(font, record + 8).unwrap() as usize;
                let length = be32(font, record + 12).unwrap() as usize;
                (
                    font[record..record + 4].to_vec(),
                    font[offset..offset + length].to_vec(),
                )
            })
            .collect()
    }

    #[test]
    fn keeps_a_single_font_as_it_is() {
        let font = sfnt(&[(b"name", b"abc")]);
        assert_eq!(face_bytes(font.clone(), 0), Some(font));
    }

    #[test]
    fn cuts_a_face_out_of_a_collection() {
        let first = sfnt(&[(b"cmap", b"one"), (b"name", b"first")]);
        let second = sfnt(&[(b"cmap", b"two!"), (b"name", b"second")]);
        // A collection header, then both fonts with their offsets moved into the file.
        let mut ttc = b"ttcf".to_vec();
        ttc.extend_from_slice(&[0, 2, 0, 0]);
        ttc.extend_from_slice(&2u32.to_be_bytes());
        let header = 12 + 8;
        let mut body = Vec::new();
        let mut starts = Vec::new();
        for font in [&first, &second] {
            let start = header + body.len();
            starts.push(start as u32);
            let mut moved = font.clone();
            for i in 0..be16(font, 4).unwrap() as usize {
                let at = 12 + 16 * i + 8;
                let offset = be32(font, at).unwrap() + start as u32;
                moved[at..at + 4].copy_from_slice(&offset.to_be_bytes());
            }
            body.extend(moved);
        }
        for start in starts {
            ttc.extend_from_slice(&start.to_be_bytes());
        }
        ttc.extend(body);

        let cut = face_bytes(ttc.clone(), 1).unwrap();
        assert_eq!(&cut[0..4], &[0, 1, 0, 0]);
        assert_eq!(tables(&cut), tables(&second));
        assert_eq!(tables(&face_bytes(ttc.clone(), 0).unwrap()), tables(&first));
        assert_eq!(face_bytes(ttc.clone(), 2), None);
        assert_eq!(face_bytes(ttc[..30].to_vec(), 1), None);
    }

    #[test]
    fn names_styles_like_font_menus() {
        assert_eq!(weight_name(400), "");
        assert_eq!(weight_name(700), "Bold");
        assert_eq!(weight_name(300), "Light");
        assert!(is_collection(std::path::Path::new("/f/Noto.TTC")));
        assert!(!is_collection(std::path::Path::new("/f/Noto.ttf")));
    }

    #[test]
    fn lists_installed_fonts_with_unique_labels() {
        let fonts = SystemFonts::default();
        let faces = fonts.faces();
        let labels: std::collections::HashSet<_> =
            faces.iter().map(|f| f.font.label.to_lowercase()).collect();
        assert_eq!(labels.len(), faces.len());
        for (i, face) in faces.iter().enumerate() {
            assert_eq!(face.font.id as usize, i);
        }
    }

    #[test]
    fn cut_faces_of_installed_collections_load_on_their_own() {
        let fonts = SystemFonts::default();
        // Skipped on computers without font collections.
        for face in fonts
            .faces()
            .iter()
            .filter(|f| f.font.from_collection)
            .take(3)
        {
            let cut = face_bytes(std::fs::read(&face.path).unwrap(), face.index).unwrap();
            let mut db = fontdb::Database::new();
            db.load_font_data(cut);
            let loaded: Vec<_> = db.faces().collect();
            assert_eq!(loaded.len(), 1, "{}", face.font.label);
            assert!(
                loaded[0]
                    .families
                    .iter()
                    .any(|(name, _)| *name == face.font.family)
            );
        }
    }
}

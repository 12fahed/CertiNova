//! Updates from GitHub Releases (tauri-plugin-updater). The page asks for a check, shows what
//! it found, and only on the person's click downloads, verifies and installs the update. The
//! signature is checked against the public key in tauri.conf.json before anything is written.
//! Packages a system package manager owns (.deb) are not replaced: the page links to the
//! release instead.

use crate::error::{CommandError, CommandResult};
use serde::Serialize;
use std::sync::Mutex;
use tauri::ipc::Channel;
use tauri::utils::config::BundleType;
use tauri::utils::platform::bundle_type;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::{Update, UpdaterExt};

const RELEASES: &str = "https://github.com/12fahed/CertiNova/releases";

/// Where an update can come from, set at build time by how the app was packaged.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
pub enum InstallKind {
    /// The app replaces itself: AppImage, Windows installer.
    Install,
    /// Installed by a package manager, or not packaged: the person downloads it.
    ReleasePage,
}

pub fn install_kind(bundle: Option<BundleType>) -> InstallKind {
    match bundle {
        Some(BundleType::AppImage | BundleType::Nsis | BundleType::Msi) => InstallKind::Install,
        _ => InstallKind::ReleasePage,
    }
}

/// The release a desktop version is published under (`desktop-v<version>` tags).
pub fn release_page(version: &str) -> String {
    format!("{RELEASES}/tag/desktop-v{version}")
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Available {
    version: String,
    current_version: String,
    /// The release notes as written, shown as plain text.
    notes: Option<String>,
    /// RFC 3339.
    date: Option<String>,
    install: InstallKind,
    /// Windows: the installer replaces the app while it is closed.
    exits_to_install: bool,
    release_page: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

#[derive(Default)]
pub struct Updates {
    found: Mutex<Option<Update>>,
}

impl Updates {
    fn found(&self) -> CommandResult<Update> {
        self.found
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
            .ok_or_else(|| CommandError::invalid("Check for updates first"))
    }

    fn keep(&self, update: Option<Update>) {
        *self.found.lock().unwrap_or_else(|p| p.into_inner()) = update;
    }
}

fn failed(error: impl std::fmt::Display) -> CommandError {
    CommandError::new("update", error.to_string())
}

/// Debug builds only: `CERTINOVA_UPDATE_ENDPOINT` replaces the endpoint, for testing updates
/// against a local server. Release builds always ask GitHub.
fn endpoint_override() -> Option<String> {
    if cfg!(debug_assertions) {
        std::env::var("CERTINOVA_UPDATE_ENDPOINT").ok()
    } else {
        None
    }
}

fn updater(app: &tauri::AppHandle) -> CommandResult<tauri_plugin_updater::Updater> {
    let mut builder = app.updater_builder();
    if let Some(url) = endpoint_override() {
        let url = url.parse().map_err(failed)?;
        builder = builder.endpoints(vec![url]).map_err(failed)?;
    }
    builder.build().map_err(failed)
}

#[tauri::command]
pub async fn update_check(
    app: tauri::AppHandle,
    updates: tauri::State<'_, Updates>,
) -> CommandResult<Option<Available>> {
    let update = updater(&app)?.check().await.map_err(failed)?;
    let available = update.as_ref().map(|update| Available {
        version: update.version.clone(),
        current_version: update.current_version.clone(),
        notes: update.body.clone(),
        date: update.raw_json["pub_date"].as_str().map(str::to_owned),
        install: install_kind(bundle_type()),
        exits_to_install: cfg!(windows),
        release_page: release_page(&update.version),
    });
    updates.keep(update);
    Ok(available)
}

/// Downloads, verifies and installs the update found by the last check. On Windows the
/// installer takes over and the app exits; elsewhere `update_restart` starts the new version.
#[tauri::command]
pub async fn update_install(
    updates: tauri::State<'_, Updates>,
    on_progress: Channel<Progress>,
) -> CommandResult<()> {
    if install_kind(bundle_type()) != InstallKind::Install {
        return Err(CommandError::invalid(
            "This copy is managed by the system: download the update from the release page",
        ));
    }
    let update = updates.found()?;
    let mut progress = Progress {
        downloaded: 0,
        total: None,
    };
    let mut reported = 0;
    update
        .download_and_install(
            |chunk, total| {
                progress.downloaded += chunk as u64;
                progress.total = total;
                // About a hundred messages for any size, not one per network chunk.
                let step = total.map_or(1 << 20, |total| (total / 100).max(1));
                if progress.downloaded - reported >= step {
                    reported = progress.downloaded;
                    let _ = on_progress.send(progress.clone());
                }
            },
            || {},
        )
        .await
        .map_err(failed)?;
    let _ = on_progress.send(progress);
    updates.keep(None);
    Ok(())
}

#[tauri::command]
pub fn update_restart(app: tauri::AppHandle) {
    app.restart()
}

/// Opens the release page of the update found by the last check in the browser.
#[tauri::command]
pub fn update_open_page(
    app: tauri::AppHandle,
    updates: tauri::State<'_, Updates>,
) -> CommandResult<()> {
    let update = updates.found()?;
    app.opener()
        .open_url(release_page(&update.version), None::<&str>)
        .map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_self_contained_bundles_install_updates() {
        assert_eq!(
            install_kind(Some(BundleType::AppImage)),
            InstallKind::Install
        );
        assert_eq!(install_kind(Some(BundleType::Nsis)), InstallKind::Install);
        assert_eq!(
            install_kind(Some(BundleType::Deb)),
            InstallKind::ReleasePage
        );
        assert_eq!(
            install_kind(Some(BundleType::Rpm)),
            InstallKind::ReleasePage
        );
        assert_eq!(install_kind(None), InstallKind::ReleasePage);
    }

    #[test]
    fn links_to_the_desktop_release() {
        assert_eq!(
            release_page("2.1.0"),
            "https://github.com/12fahed/CertiNova/releases/tag/desktop-v2.1.0"
        );
    }

    #[test]
    fn sends_kebab_case_kinds() {
        assert_eq!(
            serde_json::to_string(&InstallKind::ReleasePage).unwrap(),
            "\"release-page\""
        );
    }
}

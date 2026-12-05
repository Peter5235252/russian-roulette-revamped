//! The bundled Chromium runtime: install/verify/repair/uninstall as a second component next to the game,
//! plus the app-window session (game server + Chromium) the launcher's Play button starts.
//!
//! The runtime is Chrome for Testing, pinned by version and SHA-256 in the release manifest. It is run
//! with a private, launcher-owned profile (`<install>/runtime-profile`), never the user's browser profile.

use crate::{
    downloader::{download_resource, Progress, Resource},
    installer::Store,
    manifest::{is_safe_runtime_path, ReleaseManifest, RuntimeArtifact, Target},
    GAME_ADDRESS, PREVIEW_ADDRESS,
};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    ffi::OsString,
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    net::{SocketAddr, TcpStream, ToSocketAddrs},
    path::{Path, PathBuf},
    process::{Child, Command, ExitStatus, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
use tempfile::TempDir;

pub const WINDOW_TITLE: &str = "Russian Roulette Revamped";
/// Linux/X11 class name and the base of the Wayland app id. Chromium derives the real app id of an
/// `--app` window from the URL host and profile name (see `LINUX_APP_ID`).
pub const WM_CLASS: &str = "RouletteRevamped";
/// Wayland app id / X11 class Chromium assigns to `--app=http://127.0.0.1:<port>/` windows with a profile
/// directory named `Default`. The desktop entry that gives the window its name and icon uses it.
pub const LINUX_APP_ID: &str = "chrome-127.0.0.1__-Default";
pub const LAUNCHER_APP_ID: &str = "io.github.Peter5235252.RouletteRevamped";
const ICON_PNG: &[u8] = include_bytes!("../assets/icon.png");

const MAX_RUNTIME_FILES: usize = 20_000;
const MAX_RUNTIME_BYTES: u64 = 2_500_000_000;

#[derive(Clone, Serialize, Deserialize)]
pub struct InstalledRuntime {
    pub artifact: RuntimeArtifact,
    directory: String,
    /// Inventory recorded while extracting the SHA-256-pinned archive; verify and repair compare against it.
    pub files: Vec<crate::manifest::ArtifactFile>,
}

impl InstalledRuntime {
    pub fn version(&self) -> &str {
        &self.artifact.version
    }
}

// ---------------------------------------------------------------------------------------------
// Install / verify / uninstall
// ---------------------------------------------------------------------------------------------

impl Store {
    pub fn runtime_profile(&self) -> PathBuf {
        self.root.join("runtime-profile")
    }

    fn runtime_metadata(&self) -> PathBuf {
        self.root.join("installed-runtime.json")
    }

    pub(crate) fn runtime_dir(&self, installed: &InstalledRuntime) -> Result<PathBuf> {
        if !installed.directory.starts_with("runtime-")
            || !installed
                .directory
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        {
            bail!("Runtime record has an invalid directory");
        }
        let runtimes = self.root.join("runtimes").canonicalize()?;
        let dir = runtimes.join(&installed.directory);
        if dir.canonicalize()?.parent() != Some(runtimes.as_path())
            || !fs::symlink_metadata(&dir)?.is_dir()
        {
            bail!("Runtime record points outside the managed directory");
        }
        Ok(dir)
    }

    pub fn runtime_installed(&self) -> Result<Option<InstalledRuntime>> {
        let file = match File::open(self.runtime_metadata()) {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error.into()),
        };
        let installed: InstalledRuntime = serde_json::from_reader(file.take(8_000_000))
            .context("The runtime record is unreadable")?;
        crate::manifest::validate_runtime(&installed.artifact)?;
        if installed.artifact.target != Target::current()? {
            bail!("The runtime is for a different platform");
        }
        if installed.files.len() > MAX_RUNTIME_FILES
            || !installed
                .files
                .iter()
                .all(|f| is_safe_runtime_path(&f.path) && crate::manifest::valid_sha256(&f.sha256))
            || !installed
                .files
                .iter()
                .any(|f| f.path == installed.artifact.entrypoint && f.link_target.is_none())
        {
            bail!("The runtime record has an invalid file inventory");
        }
        Ok(Some(installed))
    }

    /// True when the manifest offers a runtime that differs from the installed one (or none is installed).
    pub fn runtime_needs_install(&self, manifest: &ReleaseManifest) -> bool {
        let Ok(target) = Target::current() else {
            return false;
        };
        let Ok(offered) = manifest.runtime_for(&target) else {
            return false;
        };
        match self.runtime_installed() {
            Ok(Some(installed)) => installed.artifact.sha256 != offered.sha256,
            _ => true,
        }
    }

    pub fn install_runtime(
        &self,
        manifest: &ReleaseManifest,
        cancelled: &AtomicBool,
        progress: impl FnMut(Progress),
    ) -> Result<()> {
        let _lock = self.lock()?;
        let artifact = manifest.runtime_for(&Target::current()?)?;
        self.install_runtime_artifact(artifact, cancelled, progress)
    }

    /// Re-installs exactly the pinned artifact recorded for the active runtime (repair).
    pub fn repair_runtime(
        &self,
        cancelled: &AtomicBool,
        progress: impl FnMut(Progress),
    ) -> Result<()> {
        let _lock = self.lock()?;
        let installed = self.runtime_installed()?.context("No installed runtime")?;
        self.install_runtime_artifact(&installed.artifact, cancelled, progress)
    }

    fn install_runtime_artifact(
        &self,
        artifact: &RuntimeArtifact,
        cancelled: &AtomicBool,
        mut progress: impl FnMut(Progress),
    ) -> Result<()> {
        crate::manifest::validate_runtime(artifact)?;
        let resource = Resource {
            url: &artifact.url,
            size: artifact.size,
            sha256: &artifact.sha256,
        };
        // A pre-downloaded archive (offline installs, CI) is accepted but must match the same pinned
        // size and SHA-256 as a download.
        let cached = std::env::var_os("ROULETTE_RUNTIME_ARCHIVE_DIR")
            .and_then(|dir| {
                let name = artifact.url.rsplit('/').next()?.to_owned();
                let path = Path::new(&dir).join(name);
                path.is_file().then_some(path)
            })
            .and_then(|path| verified_local_file(&path, &resource, cancelled).ok());
        let mut cached_file;
        let mut downloaded;
        let archive: &mut File = match cached {
            Some(file) => {
                progress(Progress {
                    bytes: artifact.size,
                    total: artifact.size,
                    bytes_per_second: 0,
                });
                cached_file = file;
                &mut cached_file
            }
            None => {
                downloaded = download_resource(&resource, &self.root, cancelled, progress)?;
                downloaded.as_file_mut()
            }
        };
        archive.seek(SeekFrom::Start(0))?;
        let stage = tempfile::Builder::new()
            .prefix("runtime-")
            .tempdir_in(self.root.join("runtimes"))?;
        let files = extract_runtime(archive, stage.path(), artifact, cancelled)?;
        self.activate_runtime(stage, artifact, files, cancelled)
    }

    fn activate_runtime(
        &self,
        stage: TempDir,
        artifact: &RuntimeArtifact,
        files: Vec<crate::manifest::ArtifactFile>,
        cancelled: &AtomicBool,
    ) -> Result<()> {
        if cancelled.load(Ordering::Relaxed) {
            bail!("Installation cancelled");
        }
        let previous = self.runtime_installed().ok().flatten();
        let directory = stage
            .path()
            .file_name()
            .and_then(|s| s.to_str())
            .context("Invalid staging directory")?
            .to_owned();
        let installed = InstalledRuntime {
            artifact: artifact.clone(),
            directory,
            files,
        };
        let mut metadata = tempfile::NamedTempFile::new_in(&self.root)?;
        serde_json::to_writer(&mut metadata, &installed)?;
        metadata.as_file().sync_all()?;
        let path = stage.keep();
        if let Err(error) = metadata.persist(self.runtime_metadata()) {
            let _ = fs::remove_dir_all(path);
            return Err(error.error.into());
        }
        // The previous runtime is ~400 MB; drop it once the pointer has moved. A failure only leaks disk.
        if let Some(previous) = previous {
            if previous.directory != installed.directory {
                let _ = fs::remove_dir_all(self.root.join("runtimes").join(previous.directory));
            }
        }
        Ok(())
    }

    pub fn verify_runtime(&self) -> Result<()> {
        let _lock = self.lock()?;
        let installed = self.runtime_installed()?.context("No installed runtime")?;
        verify_runtime_files(&self.runtime_dir(&installed)?, &installed.files)
    }

    pub fn uninstall_runtime(&self) -> Result<()> {
        let _lock = self.lock()?;
        let Some(installed) = self.runtime_installed()? else {
            return Ok(());
        };
        let dir = self.runtime_dir(&installed)?;
        fs::remove_file(self.runtime_metadata())?;
        fs::remove_dir_all(dir)?;
        Ok(())
    }

    /// Verifies the installed runtime and returns the browser executable.
    fn verified_runtime(&self) -> Result<PathBuf> {
        let installed = self
            .runtime_installed()?
            .context("The Chromium runtime is not installed")?;
        let dir = self.runtime_dir(&installed)?;
        verify_runtime_files(&dir, &installed.files).context("Chromium runtime files need repair")?;
        Ok(dir.join(&installed.artifact.entrypoint))
    }
}

fn verified_local_file(
    path: &Path,
    resource: &Resource<'_>,
    cancelled: &AtomicBool,
) -> Result<File> {
    let mut file = File::open(path)?;
    if file.metadata()?.len() != resource.size {
        bail!("Archive size differs from the pin");
    }
    let mut hash = Sha256::new();
    let mut buffer = [0; 65536];
    loop {
        if cancelled.load(Ordering::Relaxed) {
            bail!("Installation cancelled");
        }
        let count = file.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        hash.update(&buffer[..count]);
    }
    if !hex::encode(hash.finalize()).eq_ignore_ascii_case(resource.sha256) {
        bail!("Archive SHA-256 differs from the pin");
    }
    Ok(file)
}

struct HashingWriter<'a, W: Write> {
    inner: W,
    hash: &'a mut Sha256,
}

impl<W: Write> Write for HashingWriter<'_, W> {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let count = self.inner.write(buf)?;
        self.hash.update(&buf[..count]);
        Ok(count)
    }
    fn flush(&mut self) -> std::io::Result<()> {
        self.inner.flush()
    }
}

/// Extracts the pinned archive below `root`, removing `strip_prefix`, and returns the recorded inventory.
/// Only regular files and (macOS framework) relative symlinks that stay inside `root` are accepted.
pub(crate) fn extract_runtime(
    file: &mut File,
    root: &Path,
    artifact: &RuntimeArtifact,
    cancelled: &AtomicBool,
) -> Result<Vec<crate::manifest::ArtifactFile>> {
    let mut zip = zip::ZipArchive::new(file)?;
    if zip.len() > MAX_RUNTIME_FILES {
        bail!("Runtime archive has too many entries");
    }
    let mut inventory = Vec::new();
    let mut links: Vec<(String, String)> = Vec::new();
    let mut seen = HashSet::new();
    let mut total = 0u64;
    for index in 0..zip.len() {
        if cancelled.load(Ordering::Relaxed) {
            bail!("Installation cancelled");
        }
        let entry = zip.by_index(index)?;
        let name = entry.name().to_owned();
        let relative = name
            .strip_prefix(&artifact.strip_prefix)
            .context("Runtime archive entry is outside the expected folder")?;
        if relative.is_empty() {
            continue;
        }
        if entry.is_dir() {
            let relative = relative.trim_end_matches('/');
            if !is_safe_runtime_path(relative) {
                bail!("Runtime archive contains an unsafe directory name");
            }
            fs::create_dir_all(root.join(relative))?;
            continue;
        }
        if !is_safe_runtime_path(relative) || !seen.insert(relative.to_ascii_lowercase()) {
            bail!("Runtime archive contains an unsafe or duplicate path");
        }
        if entry.is_symlink() {
            let mut payload = Vec::new();
            if entry.take(4097).read_to_end(&mut payload)? > 4096 {
                bail!("Runtime archive contains an oversized link");
            }
            let target = String::from_utf8(payload).context("Runtime link target is not UTF-8")?;
            if !link_stays_inside(relative, &target) {
                bail!("Runtime archive contains a link that leaves the runtime");
            }
            links.push((relative.to_owned(), target));
            continue;
        }
        let mode = entry.unix_mode();
        if !entry.is_file() || mode.is_some_and(|m| !matches!(m & 0o170000, 0 | 0o100000)) {
            bail!("Runtime archive entry must be a regular file");
        }
        let size = entry.size();
        total = total.saturating_add(size);
        if total > MAX_RUNTIME_BYTES {
            bail!("Runtime archive expands beyond the size limit");
        }
        let path = root.join(relative);
        fs::create_dir_all(path.parent().context("Runtime entry has no parent")?)?;
        let mut output = OpenOptions::new().write(true).create_new(true).open(&path)?;
        let mut hash = Sha256::new();
        let written = std::io::copy(
            &mut entry.take(size + 1),
            &mut HashingWriter {
                inner: &mut output,
                hash: &mut hash,
            },
        )?;
        if written != size {
            bail!("Extracted runtime file has an unexpected size");
        }
        let executable =
            relative == artifact.entrypoint || mode.is_some_and(|mode| mode & 0o111 != 0);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            output.set_permissions(fs::Permissions::from_mode(if executable { 0o755 } else { 0o644 }))?;
        }
        inventory.push(crate::manifest::ArtifactFile {
            path: relative.to_owned(),
            sha256: hex::encode(hash.finalize()),
            size,
            executable,
            link_target: None,
        });
    }
    // Links are created last, so no extraction step ever writes through one.
    for (path, target) in links {
        #[cfg(target_os = "macos")]
        std::os::unix::fs::symlink(&target, root.join(&path))?;
        #[cfg(not(target_os = "macos"))]
        {
            let _ = (&path, &target);
            bail!("Runtime links are only supported on macOS");
        }
        #[cfg(target_os = "macos")]
        inventory.push(crate::manifest::ArtifactFile {
            sha256: hex::encode(Sha256::digest(target.as_bytes())),
            size: target.len() as u64,
            executable: false,
            link_target: Some(target),
            path,
        });
    }
    if !inventory
        .iter()
        .any(|file| file.path == artifact.entrypoint && file.size > 0)
    {
        bail!("Runtime archive does not contain its browser executable");
    }
    Ok(inventory)
}

/// A link target must be relative and, resolved against the link's directory, remain below the root.
fn link_stays_inside(link: &str, target: &str) -> bool {
    if target.is_empty() || target.starts_with('/') || target.contains(['\\', '\0']) {
        return false;
    }
    let mut depth = link.split('/').count() as i64 - 1;
    for part in target.split('/') {
        match part {
            "" | "." => {}
            ".." => depth -= 1,
            _ => depth += 1,
        }
        if depth < 0 {
            return false;
        }
    }
    true
}

pub(crate) fn verify_runtime_files(
    root: &Path,
    files: &[crate::manifest::ArtifactFile],
) -> Result<()> {
    let canonical = root.canonicalize()?;
    for expected in files {
        verify_runtime_file(root, &canonical, expected)
            .with_context(|| format!("Verification failed for {}", expected.path))?;
    }
    Ok(())
}

fn verify_runtime_file(
    root: &Path,
    canonical: &Path,
    expected: &crate::manifest::ArtifactFile,
) -> Result<()> {
    let path = root.join(&expected.path);
    if let Some(target) = &expected.link_target {
        if fs::read_link(&path)? != Path::new(target)
            || !path.canonicalize()?.starts_with(canonical)
            || hex::encode(Sha256::digest(target.as_bytes())) != expected.sha256.to_ascii_lowercase()
        {
            bail!("Link differs from its inventory");
        }
        return Ok(());
    }
    if !path.canonicalize()?.starts_with(canonical) || !fs::symlink_metadata(&path)?.is_file() {
        bail!("Expected a regular file inside the runtime");
    }
    let file = File::open(path)?;
    if file.metadata()?.len() != expected.size {
        bail!("File size differs");
    }
    #[cfg(unix)]
    if expected.executable {
        use std::os::unix::fs::PermissionsExt;
        if file.metadata()?.permissions().mode() & 0o100 == 0 {
            bail!("Expected an executable file");
        }
    }
    let mut hash = Sha256::new();
    std::io::copy(&mut file.take(expected.size + 1), &mut hash)?;
    if !hex::encode(hash.finalize()).eq_ignore_ascii_case(&expected.sha256) {
        bail!("SHA-256 differs");
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Chromium command line and profile
// ---------------------------------------------------------------------------------------------

pub fn game_address(preview: bool) -> &'static str {
    if preview {
        PREVIEW_ADDRESS
    } else {
        GAME_ADDRESS
    }
}

/// The page the app window opens. `desktop=1` switches the game into its desktop-shell mode.
pub fn game_url(preview: bool) -> String {
    format!("http://{}/?desktop=1", game_address(preview))
}

/// Command line for the bundled Chromium. `first_run` adds the initial window size; afterwards Chromium
/// restores the user's last size and position for the app window.
pub fn chromium_args(profile: &Path, url: &str, first_run: bool) -> Vec<OsString> {
    let mut args: Vec<OsString> = Vec::new();
    let mut flag = |value: String| args.push(value.into());
    // Frameless app window: no tabs, no address bar, no browser menu.
    flag(format!("--app={url}"));
    flag(format!("--user-data-dir={}", profile.display()));
    flag(format!("--class={WM_CLASS}"));
    if first_run {
        flag("--window-size=1280,800".into());
    }
    // First run, default-browser, crash and update prompts.
    flag("--no-first-run".into());
    flag("--no-default-browser-check".into());
    flag("--hide-crash-restore-bubble".into());
    flag("--noerrdialogs".into());
    flag("--disable-search-engine-choice-screen".into());
    // Suppresses every infobar, including Chrome for Testing's "intended for automated testing" bar and
    // the "unsupported command-line flag" bar that the WebGPU flag below would otherwise raise.
    flag("--disable-infobars".into());
    // No network chatter, sync, extensions, component updates or crash upload from the private profile.
    flag("--disable-background-networking".into());
    flag("--disable-component-update".into());
    flag("--disable-sync".into());
    flag("--disable-default-apps".into());
    flag("--disable-extensions".into());
    flag("--disable-component-extensions-with-background-pages".into());
    flag("--disable-breakpad".into());
    flag("--disable-client-side-phishing-detection".into());
    flag("--disable-domain-reliability".into());
    flag("--disable-print-preview".into());
    flag("--no-pings".into());
    flag("--no-service-autorun".into());
    flag("--password-store=basic".into());
    flag("--use-mock-keychain".into());
    flag("--disable-features=Translate,TranslateUI,MediaRouter,OptimizationHints,GlobalMediaControls,AutofillServerCommunication".into());
    // Game input: no pull-to-refresh or swipe navigation, audio without a prior click.
    flag("--overscroll-history-navigation=0".into());
    flag("--disable-pinch".into());
    flag("--autoplay-policy=no-user-gesture-required".into());
    // WebGPU. Chrome 158 exposes it on Linux/Windows/macOS GPUs it supports; this switch also enables it on
    // drivers the browser would otherwise leave off. The Vulkan feature flags are deliberately not passed:
    // on Wayland they break compositing (blank window). The game keeps its WebGL 2 fallback.
    flag("--enable-unsafe-webgpu".into());
    #[cfg(target_os = "linux")]
    flag("--ozone-platform-hint=auto".into());
    args
}

/// Preferences written into the private profile before every launch (merged into any existing file).
/// `devtools.availability = 2` disables developer tools, view-source and the devtools shortcuts; the
/// remaining keys keep bubbles, prompts and password/translate UI away. `exit_type = Normal` prevents the
/// crash-restore bubble after the launcher had to kill the browser.
pub fn prepare_profile(profile: &Path) -> Result<bool> {
    let default = profile.join("Default");
    fs::create_dir_all(&default)?;
    let preferences = default.join("Preferences");
    let first_run = !preferences.exists();
    let mut value: serde_json::Value = match fs::read(&preferences) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| serde_json::json!({})),
        Err(_) => serde_json::json!({}),
    };
    if !value.is_object() {
        value = serde_json::json!({});
    }
    merge(
        &mut value,
        &serde_json::json!({
            "devtools": {"availability": 2},
            "translate": {"enabled": false},
            "credentials_enable_service": false,
            "autofill": {"profile_enabled": false, "credit_card_enabled": false},
            "profile": {
                "exit_type": "Normal",
                "exited_cleanly": true,
                "password_manager_enabled": false
            },
            "browser": {"check_default_browser": false, "has_seen_welcome_page": true},
            "safebrowsing": {"enabled": false},
            "signin": {"allowed": false},
            "background_mode": {"enabled": false},
            "download": {"prompt_for_download": false}
        }),
    );
    write_json_atomic(&preferences, &value)?;
    let state_path = profile.join("Local State");
    let mut state: serde_json::Value = match fs::read(&state_path) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| serde_json::json!({})),
        Err(_) => serde_json::json!({}),
    };
    if !state.is_object() {
        state = serde_json::json!({});
    }
    merge(
        &mut state,
        &serde_json::json!({
            "browser": {"check_default_browser": false},
            "background_mode": {"enabled": false},
            "breadcrumbs": {"enabled": false},
            "user_experience_metrics": {"reporting_enabled": false}
        }),
    );
    write_json_atomic(&state_path, &state)?;
    Ok(first_run)
}

fn merge(target: &mut serde_json::Value, patch: &serde_json::Value) {
    match (target, patch) {
        (serde_json::Value::Object(target), serde_json::Value::Object(patch)) => {
            for (key, value) in patch {
                merge(target.entry(key.clone()).or_insert(serde_json::Value::Null), value);
            }
        }
        (target, patch) => *target = patch.clone(),
    }
}

fn write_json_atomic(path: &Path, value: &serde_json::Value) -> Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().context("No parent directory")?)?;
    serde_json::to_writer(&mut file, value)?;
    file.as_file().sync_all()?;
    file.persist(path).map_err(|error| error.error)?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Session: game server + app window
// ---------------------------------------------------------------------------------------------

#[derive(Default, Clone)]
pub struct SessionOptions {
    /// Use the preview origin (`127.0.0.1:53484`) instead of the stable one.
    pub preview: bool,
    /// Extra Chromium arguments appended last. Used by headless smoke tests only.
    pub extra_browser_args: Vec<OsString>,
    /// When set, a Linux desktop entry for this launcher executable is written so the window shows
    /// the game's name and icon in the task bar and application menu.
    pub desktop_entry_for: Option<PathBuf>,
}

pub enum SessionState {
    Running,
    /// The game window was closed; the server has been stopped.
    WindowClosed(ExitStatus),
    /// Chromium returned immediately because another instance already owns the private profile.
    WindowForwarded,
    /// The local game server stopped unexpectedly; the window has been closed.
    ServerStopped(ExitStatus),
}

pub struct Session {
    server: Child,
    browser: Child,
    started: Instant,
    address: &'static str,
    logs: PathBuf,
    log_offset: u64,
    reported: Option<String>,
    pub browser_args: Vec<OsString>,
}

impl Session {
    pub fn address(&self) -> &'static str {
        self.address
    }

    pub fn browser_pid(&self) -> u32 {
        self.browser.id()
    }

    pub fn poll(&mut self) -> SessionState {
        if let Ok(Some(status)) = self.browser.try_wait() {
            self.stop_server();
            if status.success() && self.started.elapsed() < Duration::from_secs(3) {
                return SessionState::WindowForwarded;
            }
            return SessionState::WindowClosed(status);
        }
        if let Ok(Some(status)) = self.server.try_wait() {
            terminate(&mut self.browser);
            return SessionState::ServerStopped(status);
        }
        SessionState::Running
    }

    /// Human-readable renderer the game reported (for example `WebGPU (nvidia turing)`), once known.
    /// The first sighting is also written to launcher.log.
    pub fn renderer(&mut self) -> Option<String> {
        if self.reported.is_some() {
            return self.reported.clone();
        }
        let mut file = File::open(self.logs.join("game.log")).ok()?;
        file.seek(SeekFrom::Start(self.log_offset)).ok()?;
        let mut text = String::new();
        file.take(1_000_000).read_to_string(&mut text).ok()?;
        let line = text.lines().rev().find_map(|l| l.strip_prefix("[renderer] "))?;
        let summary = summarize_renderer(line);
        log_line(&self.logs, &format!("renderer: {summary}"));
        self.reported = Some(summary);
        self.reported.clone()
    }

    pub fn stop(&mut self) {
        terminate(&mut self.browser);
        self.stop_server();
    }

    fn stop_server(&mut self) {
        if !matches!(self.server.try_wait(), Ok(Some(_))) {
            let _ = self.server.kill();
        }
        let _ = self.server.wait();
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        self.stop();
    }
}

fn summarize_renderer(report: &str) -> String {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(report) else {
        return report.to_owned();
    };
    let adapter = value["adapter"].as_str().filter(|s| !s.is_empty());
    match value["backend"].as_str() {
        Some("webgpu") => format!("WebGPU{}", adapter.map(|a| format!(" ({a})")).unwrap_or_default()),
        Some("webgl2") => {
            let why = value["reason"].as_str().filter(|s| !s.is_empty());
            let kind = if value["fallback"].as_bool() == Some(true) {
                "WebGL 2 (fallback"
            } else {
                "WebGL 2 (selected"
            };
            format!("{kind}{})", why.map(|w| format!(": {w}")).unwrap_or_default())
        }
        _ => report.to_owned(),
    }
}

/// Asks the browser to quit (so it can flush the profile) and waits briefly before killing it.
fn terminate(child: &mut Child) {
    if matches!(child.try_wait(), Ok(Some(_))) {
        return;
    }
    #[cfg(unix)]
    {
        let _ = Command::new("kill")
            .args(["-TERM", &child.id().to_string()])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        for _ in 0..40 {
            if matches!(child.try_wait(), Ok(Some(_))) {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

pub fn log_line(logs: &Path, message: &str) {
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(logs.join("launcher.log"))
    {
        let _ = writeln!(file, "[{seconds}] {message}");
    }
}

fn trim_log(path: &Path) {
    if fs::metadata(path).is_ok_and(|m| m.len() > 4_000_000) {
        let _ = fs::remove_file(path);
    }
}

impl Store {
    /// Verifies the game and the runtime, starts the local server and opens the game in the bundled
    /// Chromium app window. Fails with an actionable message when either component needs repair.
    pub fn start_session(&self, options: &SessionOptions) -> Result<Session> {
        let _lock = self.lock()?;
        let (game_dir, server) = self.verified_game()?;
        let browser = self.verified_runtime()?;
        let logs = self.logs();
        for name in ["game.log", "runtime.log", "launcher.log"] {
            trim_log(&logs.join(name));
        }
        let address = game_address(options.preview);

        let mut server_args = vec!["--serve-only"];
        if options.preview {
            server_args.push("--preview");
        }
        let game_log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(logs.join("game.log"))?;
        let log_offset = game_log.metadata()?.len();
        let mut command = Command::new(&server);
        hide_console(&mut command);
        let mut server_child = command
            .args(&server_args)
            .current_dir(&game_dir)
            .stdin(Stdio::null())
            .stdout(game_log.try_clone()?)
            .stderr(game_log)
            .spawn()
            .context("Could not start the game server")?;
        if let Err(error) = wait_for_server(&mut server_child, address, &logs) {
            let _ = server_child.kill();
            let _ = server_child.wait();
            return Err(error);
        }

        let profile = self.runtime_profile();
        let first_run = prepare_profile(&profile)?;
        let mut args = chromium_args(&profile, &game_url(options.preview), first_run);
        args.extend(options.extra_browser_args.iter().cloned());
        #[cfg(target_os = "linux")]
        if let Some(launcher) = &options.desktop_entry_for {
            if let Err(error) = install_desktop_entries(self.root(), launcher) {
                log_line(&logs, &format!("could not write desktop entry: {error:#}"));
            }
        }
        let runtime_log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(logs.join("runtime.log"))?;
        log_line(
            &logs,
            &format!(
                "starting {} {}",
                browser.display(),
                args.iter()
                    .map(|a| a.to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join(" ")
            ),
        );
        let mut command = Command::new(&browser);
        hide_console(&mut command);
        let browser_child = command
            .args(&args)
            .stdin(Stdio::null())
            .stdout(runtime_log.try_clone()?)
            .stderr(runtime_log)
            .spawn();
        let browser_child = match browser_child {
            Ok(child) => child,
            Err(error) => {
                let _ = server_child.kill();
                let _ = server_child.wait();
                let hint = if cfg!(target_os = "linux") {
                    " (On NixOS enable programs.nix-ld; on other distributions check the browser libraries listed in docs/launcher.md.)"
                } else {
                    ""
                };
                return Err(anyhow::Error::new(error)
                    .context(format!("Could not start the Chromium runtime{hint}")));
            }
        };
        Ok(Session {
            server: server_child,
            browser: browser_child,
            started: Instant::now(),
            address,
            logs,
            log_offset,
            reported: None,
            browser_args: args,
        })
    }
}

fn hide_console(command: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = command;
}

fn wait_for_server(server: &mut Child, address: &str, logs: &Path) -> Result<()> {
    let socket: SocketAddr = address
        .to_socket_addrs()?
        .next()
        .context("Invalid game address")?;
    for _ in 0..50 {
        if let Some(status) = server.try_wait()? {
            bail!(
                "The game server exited with {status}. Port {} may already be in use; see game.log in {}",
                address.rsplit(':').next().unwrap_or(address),
                logs.display()
            );
        }
        if TcpStream::connect_timeout(&socket, Duration::from_millis(200)).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    bail!("The game server did not start in time; see game.log in {}", logs.display())
}

// ---------------------------------------------------------------------------------------------
// Linux desktop integration
// ---------------------------------------------------------------------------------------------

fn data_home() -> Option<PathBuf> {
    std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share")))
}

fn desktop_entry_paths() -> Option<(PathBuf, PathBuf)> {
    let applications = data_home()?.join("applications");
    Some((
        applications.join(format!("{LINUX_APP_ID}.desktop")),
        applications.join(format!("{LAUNCHER_APP_ID}.desktop")),
    ))
}

fn desktop_quote(path: &Path) -> String {
    // Desktop Entry spec: quote the Exec argument and escape the reserved characters.
    let mut out = String::from("\"");
    for c in path.to_string_lossy().chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            out.push('\\');
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out.replace('%', "%%")
}

/// Writes the entries that give the game window its name and icon (matching the app id Chromium
/// assigns) and a menu entry for the launcher. Idempotent; paths are user-level XDG directories.
pub fn install_desktop_entries(store_root: &Path, launcher: &Path) -> Result<()> {
    let (window_entry, launcher_entry) = desktop_entry_paths().context("No XDG data directory")?;
    let icon = store_root.join("icon.png");
    if fs::read(&icon).ok().as_deref() != Some(ICON_PNG) {
        fs::write(&icon, ICON_PNG)?;
    }
    fs::create_dir_all(window_entry.parent().unwrap())?;
    let exec = desktop_quote(launcher);
    let window = format!(
        "[Desktop Entry]\nType=Application\nName={WINDOW_TITLE}\nComment=Crime-noir Russian roulette duel\nExec={exec}\nIcon={}\nCategories=Game;\nStartupWMClass={LINUX_APP_ID}\nNoDisplay=true\n",
        icon.display()
    );
    let menu = format!(
        "[Desktop Entry]\nType=Application\nName={WINDOW_TITLE}\nComment=Crime-noir Russian roulette duel\nExec={exec}\nIcon={}\nCategories=Game;\nTerminal=false\nStartupWMClass={LAUNCHER_APP_ID}\n",
        icon.display()
    );
    for (path, text) in [(window_entry, window), (launcher_entry, menu)] {
        if fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
            fs::write(path, text)?;
        }
    }
    Ok(())
}

pub fn remove_desktop_entries() {
    if let Some((window, launcher)) = desktop_entry_paths() {
        let _ = fs::remove_file(window);
        let _ = fs::remove_file(launcher);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::{Architecture, ArtifactFormat, OperatingSystem};

    fn artifact(entrypoint: &str) -> RuntimeArtifact {
        RuntimeArtifact {
            target: Target {
                os: OperatingSystem::Linux,
                arch: Architecture::X86_64,
            },
            version: "1.0.0.0".into(),
            url: "https://example.test/chrome-linux64.zip".into(),
            format: ArtifactFormat::Zip,
            size: 1,
            sha256: "0".repeat(64),
            strip_prefix: "chrome-linux64/".into(),
            entrypoint: entrypoint.into(),
        }
    }

    fn zip_with(entries: &[(&str, &[u8], u32)]) -> File {
        let mut file = tempfile::tempfile().unwrap();
        let mut zip = zip::ZipWriter::new(&mut file);
        for (name, bytes, mode) in entries {
            zip.start_file(
                *name,
                zip::write::SimpleFileOptions::default().unix_permissions(*mode),
            )
            .unwrap();
            zip.write_all(bytes).unwrap();
        }
        zip.finish().unwrap();
        file
    }

    #[test]
    fn extracts_strips_prefix_and_records_an_inventory_that_detects_corruption() {
        let dir = tempfile::tempdir().unwrap();
        let mut archive = zip_with(&[
            ("chrome-linux64/chrome", b"#!bin", 0o755),
            ("chrome-linux64/locales/en-US.pak", b"pak", 0o644),
        ]);
        let files = extract_runtime(
            &mut archive,
            dir.path(),
            &artifact("chrome"),
            &AtomicBool::new(false),
        )
        .unwrap();
        assert_eq!(files.len(), 2);
        assert!(files.iter().any(|f| f.path == "chrome" && f.executable));
        assert!(dir.path().join("locales/en-US.pak").is_file());
        verify_runtime_files(dir.path(), &files).unwrap();
        fs::write(dir.path().join("locales/en-US.pak"), b"bad").unwrap();
        assert!(verify_runtime_files(dir.path(), &files).is_err());
    }

    #[test]
    fn rejects_escaping_paths_foreign_roots_and_missing_entrypoints() {
        let dir = tempfile::tempdir().unwrap();
        let cancel = AtomicBool::new(false);
        for entries in [
            vec![("chrome-linux64/../evil", b"x" as &[u8], 0o644)],
            vec![("elsewhere/chrome", b"x", 0o755)],
            vec![("chrome-linux64/other", b"x", 0o644)],
            vec![("chrome-linux64/a\\b", b"x", 0o644)],
        ] {
            let mut archive = zip_with(&entries);
            assert!(extract_runtime(&mut archive, dir.path(), &artifact("chrome"), &cancel).is_err());
        }
        let mut archive = zip_with(&[("chrome-linux64/chrome", b"x", 0o755)]);
        assert!(extract_runtime(&mut archive, dir.path(), &artifact("chrome"), &AtomicBool::new(true)).is_err());
    }

    #[test]
    fn link_targets_must_stay_inside_the_runtime() {
        assert!(link_stays_inside("A.app/Frameworks/F.framework/Resources", "Versions/Current/Resources"));
        assert!(link_stays_inside("a/b/link", "../c"));
        assert!(!link_stays_inside("a/link", "../../etc"));
        assert!(!link_stays_inside("link", "/etc/passwd"));
        assert!(!link_stays_inside("link", ""));
    }

    #[test]
    fn profile_preferences_disable_devtools_and_survive_a_second_merge() {
        let dir = tempfile::tempdir().unwrap();
        assert!(prepare_profile(dir.path()).unwrap());
        let path = dir.path().join("Default/Preferences");
        let mut value: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(value["devtools"]["availability"], 2);
        // Chromium marks an unclean exit while running; the next launch must reset it.
        value["profile"]["exit_type"] = "Crashed".into();
        value["keep"] = "me".into();
        fs::write(&path, serde_json::to_vec(&value).unwrap()).unwrap();
        assert!(!prepare_profile(dir.path()).unwrap());
        let value: serde_json::Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(value["profile"]["exit_type"], "Normal");
        assert_eq!(value["keep"], "me");
    }

    #[test]
    fn chromium_arguments_describe_a_frameless_private_app_window() {
        let args: Vec<String> = chromium_args(Path::new("/p/runtime-profile"), &game_url(false), true)
            .iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect();
        assert!(args.contains(&"--app=http://127.0.0.1:53483/?desktop=1".to_owned()));
        assert!(args.contains(&"--user-data-dir=/p/runtime-profile".to_owned()));
        for required in ["--no-first-run", "--disable-infobars", "--enable-unsafe-webgpu", "--no-default-browser-check"] {
            assert!(args.contains(&required.to_owned()), "{required}");
        }
        assert!(args.iter().any(|a| a.starts_with("--window-size=")));
        let later = chromium_args(Path::new("/p"), &game_url(true), false);
        assert!(!later.iter().any(|a| a.to_string_lossy().starts_with("--window-size=")));
        assert!(!args.iter().any(|a| a.starts_with("--remote-debugging")));
    }

    #[test]
    fn renderer_reports_are_summarised() {
        assert_eq!(
            summarize_renderer(r#"{"backend":"webgpu","adapter":"nvidia turing"}"#),
            "WebGPU (nvidia turing)"
        );
        assert_eq!(
            summarize_renderer(r#"{"backend":"webgl2","fallback":true,"reason":"No compatible WebGPU adapter found on system."}"#),
            "WebGL 2 (fallback: No compatible WebGPU adapter found on system.)"
        );
    }
}

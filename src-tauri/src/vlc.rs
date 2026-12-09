//! Localización y carga dinámica de libVLC.
//!
//! PAU◉TA no enlaza libVLC en tiempo de compilación: lo carga en runtime desde
//! `resource_dir/vlc` (bundle autocontenido) o desde una instalación local de
//! VLC. Así el binario se puede compilar sin VLC y la app sigue arrancando si
//! el motor no está disponible.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use tauri::Manager;

static VLC_LIBRARY: OnceLock<Option<libloading::Library>> = OnceLock::new();
static VLC_ROOT: OnceLock<Option<PathBuf>> = OnceLock::new();

#[derive(Debug, Clone)]
pub struct VlcPaths {
    pub root: PathBuf,
    pub library: PathBuf,
    pub plugins: PathBuf,
}

/// Resuelve el directorio de VLC, configura `VLC_PLUGIN_PATH` y carga libvlc.
///
/// Orden de búsqueda:
/// 1. `resource_dir()/vlc` (bundle autocontenido).
/// 2. macOS: `/Applications/VLC.app/Contents/MacOS`.
/// 3. Windows: `C:\Program Files\VideoLAN\VLC`.
pub fn initialize(app: &tauri::AppHandle) -> Result<(), String> {
    if VLC_LIBRARY.get().is_some() {
        return Ok(());
    }

    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        roots.push(resource_dir.join("vlc"));
    }
    #[cfg(debug_assertions)]
    roots.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/vlc"));
    #[cfg(target_os = "macos")]
    roots.push(PathBuf::from("/Applications/VLC.app/Contents/MacOS"));
    #[cfg(target_os = "windows")]
    roots.push(PathBuf::from(r"C:\Program Files\VideoLAN\VLC"));

    for root in roots {
        let Some(paths) = detect_layout(&root) else {
            continue;
        };
        configure_environment(&paths);
        match load_library(&paths.library) {
            Ok(library) => {
                let _ = VLC_ROOT.set(Some(paths.root.clone()));
                let _ = VLC_LIBRARY.set(Some(library));
                eprintln!(
                    "[PAU◉TA] libVLC cargada desde {} · plugins {}",
                    paths.library.display(),
                    paths.plugins.display()
                );
                return Ok(());
            }
            Err(error) => {
                eprintln!(
                    "[PAU◉TA] libVLC encontrada en {} pero no se pudo cargar: {error}",
                    paths.library.display()
                );
            }
        }
    }

    let _ = VLC_ROOT.set(None);
    let _ = VLC_LIBRARY.set(None);
    eprintln!(
        "[PAU◉TA] libVLC no disponible. El reproductor nativo quedará desactivado hasta instalar VLC o ejecutar scripts/bundle_vlc_macos.sh."
    );
    Ok(())
}

fn detect_layout(root: &Path) -> Option<VlcPaths> {
    let (library, plugins) = if cfg!(target_os = "windows") {
        let bundled = root.join("lib").join("libvlc.dll");
        let library = if bundled.is_file() {
            bundled
        } else {
            root.join("libvlc.dll")
        };
        (library, root.join("plugins"))
    } else if cfg!(target_os = "macos") {
        let library = root.join("lib").join("libvlc.dylib");
        (library, root.join("plugins"))
    } else {
        let library = root.join("lib").join("libvlc.so");
        (library, root.join("plugins"))
    };
    if library.is_file() {
        Some(VlcPaths {
            root: root.to_path_buf(),
            library,
            plugins,
        })
    } else {
        None
    }
}

fn configure_environment(paths: &VlcPaths) {
    std::env::set_var("VLC_PLUGIN_PATH", &paths.plugins);
    std::env::set_var("PAUTA_VLC_ROOT", &paths.root);
    std::env::set_var("PAUTA_VLC_LIB", &paths.library);

    if let Some(lib_dir) = paths.library.parent() {
        prepend_env_path("PATH", lib_dir);
        #[cfg(target_os = "macos")]
        prepend_env_path("DYLD_LIBRARY_PATH", lib_dir);
    }
}

fn prepend_env_path(key: &str, directory: &Path) {
    let existing = std::env::var_os(key).unwrap_or_default();
    let mut paths = vec![directory.to_path_buf()];
    paths.extend(std::env::split_paths(&existing));
    if let Ok(joined) = std::env::join_paths(paths) {
        std::env::set_var(key, joined);
    }
}

#[allow(unsafe_code)]
fn load_library(path: &Path) -> Result<libloading::Library, String> {
    // SAFETY: la ruta se valida antes de cargar y la biblioteca se conserva
    // durante toda la vida del proceso en `VLC_LIBRARY`.
    unsafe { libloading::Library::new(path) }.map_err(|error| error.to_string())
}

/// Ruta de la biblioteca cargada, para el motor de vídeo.
#[allow(dead_code)]
pub fn library_path() -> Option<PathBuf> {
    root_path().map(|root| {
        if cfg!(target_os = "windows") {
            root.join("lib").join("libvlc.dll")
        } else if cfg!(target_os = "macos") {
            root.join("lib").join("libvlc.dylib")
        } else {
            root.join("lib").join("libvlc.so")
        }
    })
}

/// Raíz de VLC resuelta al arrancar.
#[allow(dead_code)]
pub fn root_path() -> Option<&'static Path> {
    VLC_ROOT.get().and_then(|value| value.as_deref())
}

/// Biblioteca libVLC cargada, para el motor de vídeo.
pub fn library() -> Option<&'static libloading::Library> {
    VLC_LIBRARY.get().and_then(|value| value.as_ref())
}

/// `true` si libvlc se cargó correctamente.
pub fn is_available() -> bool {
    VLC_LIBRARY
        .get()
        .is_some_and(|value| value.is_some())
}

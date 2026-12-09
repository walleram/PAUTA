#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Err(error) = pauta_app_lib::run() {
        eprintln!("PAU◉TA no pudo arrancar: {error}");
    }
}

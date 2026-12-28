use std::env;
use std::path::Path;

const LIBRARY: &str = "desktop_shell_line";
const LINUX: &str = "x86_64-unknown-linux-gnu";
const WINDOWS: &str = "x86_64-pc-windows-msvc";
const WINDOWS_LIBRARIES: [&str; 4] = [
    "bcrypt",
    "legacy_stdio_definitions",
    "synchronization",
    "ws2_32",
];

fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    println!("cargo::rustc-check-cfg=cfg(blood)");
    let target = env::var("TARGET").unwrap_or_default();
    if target != LINUX && target != WINDOWS {
        return;
    }
    let built = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("prebuilt")
        .join(&target);
    println!("cargo::rustc-cfg=blood");
    println!("cargo::rerun-if-changed={}", built.display());
    println!("cargo::rustc-link-search=native={}", built.display());
    println!("cargo::rustc-link-lib=static={LIBRARY}");
    if target == WINDOWS {
        for library in WINDOWS_LIBRARIES {
            println!("cargo::rustc-link-lib={library}");
        }
    }
}

//! Picks what to embed: the bundle and the libraries it loads from this repository (`dist/` and
//! `vendor/`), and Paper.js from `vendor/paper-hosted.js`, or, with `SCRIPTOGRAPHER_PAPER_JS=<file>`
//! set, that file, e.g. the latest `paper-hosted.js` built from Paper.js while Paper.js changes are
//! being developed. A relative path is relative to the repository. Nothing is fetched: the build
//! reads only local files.

use std::path::PathBuf;

fn main() {
    let core = PathBuf::from(std::env::var_os("CARGO_MANIFEST_DIR").unwrap_or_default()).join("..");
    println!("cargo::rerun-if-env-changed=SCRIPTOGRAPHER_PAPER_JS");
    let paper = std::env::var_os("SCRIPTOGRAPHER_PAPER_JS")
        .filter(|path| !path.is_empty())
        .map_or_else(|| core.join("vendor/paper-hosted.js"), |path| core.join(path));
    for path in [&core.join("dist/scriptographer.js"), &paper] {
        if !path.is_file() {
            println!("cargo::error=no such file: {}", path.display());
        }
    }
    for path in ["dist", "vendor"].map(|folder| core.join(folder)).iter().chain([&paper]) {
        println!("cargo::rerun-if-changed={}", path.display());
    }
    println!("cargo::rustc-env=SCRIPTOGRAPHER_CORE_PATH={}", core.display());
    println!("cargo::rustc-env=SCRIPTOGRAPHER_PAPER_JS_PATH={}", paper.display());
}

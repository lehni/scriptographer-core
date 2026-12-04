//! `cargo xtask corpus --wpt`: fetches the web-platform-tests the runtime's `wpt` test runs.

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

mod wpt_corpus;

const USAGE: &str = "usage: cargo xtask corpus --wpt
  fetch the pinned web-platform-tests the runtime runs into corpus/wpt (sha256 verified)
";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["corpus", "--wpt"] => wpt_corpus::fetch(),
        _ => Err(USAGE.to_owned()),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("{e}");
            ExitCode::FAILURE
        }
    }
}

/// The repository root, as a clean path (`join("..")` would print as `…/xtask/..`).
fn root() -> PathBuf {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    manifest.parent().unwrap_or(manifest).to_path_buf()
}

fn run(mut cmd: Command, what: &str) -> Result<(), String> {
    eprintln!("$ {what}");
    let status = cmd.status().map_err(|e| format!("{what}: failed to spawn: {e}"))?;
    if status.success() { Ok(()) } else { Err(format!("{what}: exited with {status}")) }
}

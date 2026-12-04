#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

//! The contract tests (`tests/contract/` in this repository): what every host's natives must do
//! alike, as plain testharness.js tests that each host runs (see `tests/contract/README.md`), here
//! in this runtime's V8, against the contract server (`tests/contract/server.mjs`, which needs
//! Node; skipped without it). The tests this runtime fails are listed in
//! `tests/contract-expected-failures.txt`: this test fails when another one fails, or when a
//! listed one passes. This runner evaluates the test files as plain scripts, not through the
//! bundle's `executeScript()` that scripts run through, so `import()` isn't there: the module
//! tests are on the list for that. `CONTRACT_UPDATE=1` writes the list anew; `CONTRACT_FILTER=text` runs only the
//! files whose name contains `text` and prints each test's result.

use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::Duration;

#[path = "support/harness.rs"]
mod harness;

const LIST_HEADER: &str = "# The contract tests (tests/contract/) this runtime fails, by file and title: see tests/contract.rs.\n";

/// How long a test file may take, its async tests included.
const TIMEOUT: Duration = Duration::from_secs(10);

/// The contract server, stopped when dropped.
struct Server(Child);

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

#[test]
fn contract_tests() {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/contract");
    let Ok(mut child) = Command::new("node").arg(folder.join("server.mjs")).stdout(Stdio::piped()).spawn() else {
        eprintln!("skipped: no Node for the contract server");
        return;
    };
    let mut line = String::new();
    BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let _server = Server(child);
    let address: serde_json::Value = serde_json::from_str(&line).unwrap();
    let prelude = format!("globalThis.CONTRACT = {address}");
    let testharness = harness::testharness(&folder.join("resources/testharness.js"));

    let mut files: Vec<_> =
        std::fs::read_dir(&folder).unwrap().map(|entry| entry.unwrap().path()).filter(|path| path.to_string_lossy().ends_with(".any.js")).collect();
    let filter = std::env::var("CONTRACT_FILTER").ok();
    if let Some(filter) = &filter {
        files.retain(|file| file.file_name().unwrap().to_string_lossy().contains(filter.as_str()));
    }
    files.sort();

    // The scripts' own files, for navigator.storage and localStorage, as a host keeps them:
    let storage = std::env::temp_dir().join(format!("scriptographer-contract-{}", std::process::id()));
    let mut results = harness::Results::new();
    for file in &files {
        let name = file.file_name().unwrap().to_string_lossy().into_owned();
        let source = std::fs::read_to_string(file).unwrap();
        for (test, status, message) in harness::run(&prelude, &testharness, &source, file, Some(&storage), TIMEOUT) {
            results.insert(harness::key(&name, &test), (status, message));
        }
    }
    let _ = std::fs::remove_dir_all(&storage);
    let passed = results.values().filter(|(status, _)| status == "PASS").count();
    println!("Contract: {passed} of {} pass", results.len());
    if filter.is_some() {
        for (key, (status, message)) in &results {
            println!("{status} {key}\n    {message}");
        }
        return;
    }
    let list = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/contract-expected-failures.txt");
    harness::check(&results, &list, LIST_HEADER, std::env::var_os("CONTRACT_UPDATE").is_some());
}

//! What the web-platform-tests and the contract tests share: running a testharness.js test file in
//! a runtime, and checking its results against a list of the tests expected to fail.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::time::{Duration, Instant};

use scriptographer_runtime::{Runtime, V8};

/// Reports each test's result, and the harness's, as JSON lines on the console.
const REPORTER: &str = "add_completion_callback(function (tests, status) {\n\
    for (const test of tests) console.log(JSON.stringify(['test', test.name, test.status, test.message]));\n\
    console.log(JSON.stringify(['done', status.status, status.message]));\n\
});";

/// testharness.js's test statuses.
const STATUSES: [&str; 5] = ["PASS", "FAIL", "TIMEOUT", "NOTRUN", "PRECONDITION_FAILED"];

/// Each test's result by file and title: its status and message.
pub type Results = BTreeMap<String, (String, String)>;

/// testharness.js from `path`, made to run in a script as in a shell: scripts have a DOM of their
/// own (linkedom), which would make it wait for a window's load event.
pub fn testharness(path: &Path) -> String {
    let source = std::fs::read_to_string(path).unwrap();
    let window_check = "if ('document' in global_scope) {";
    assert!(source.contains(window_check), "testharness.js no longer checks for a window this way");
    source.replacen(window_check, "if (false) {", 1)
}

/// Each test of `source`, which sets up the scope and runs testharness.js and then the test
/// `file`, with its status and message; the file's own name when the harness reported nothing.
/// The script runs at `file`, so what it starts or imports is found next to it, and keeps its own
/// files in `storage`, as a host's scripts do, when given.
pub fn run(prelude: &str, testharness: &str, source: &str, file: &Path, storage: Option<&Path>, timeout: Duration) -> Vec<(String, String, String)> {
    let source = format!("{prelude}\n;\n{testharness}\n;\n{REPORTER}\n;\n{source}");
    let mut runtime = Runtime::<V8>::new().unwrap();
    let setup = scriptographer_runtime::Setup {
        file: Some(file.to_string_lossy().into_owned()),
        storage: storage.map(Path::to_path_buf),
        ..Default::default()
    };
    // The test runs in the realm, but sets up as a script does:
    let scope = runtime.create_scope(800.0, 600.0).unwrap();
    runtime.set_script(&scope, &setup).unwrap();
    let interrupt = runtime.interrupt().unwrap();
    let (stop, stopped) = std::sync::mpsc::channel::<()>();
    let watchdog = std::thread::spawn(move || {
        // Only a script that runs on after the test gave up is stopped: an interrupt while none
        // runs would stop the next runtime's first one.
        if stopped.recv_timeout(timeout * 2).is_err() {
            interrupt();
        }
    });

    let mut results = Vec::new();
    let mut error = None;
    let started = Instant::now();
    if let Err(e) = runtime.eval(&source) {
        error = Some(e.to_string());
    }
    let mut done = false;
    while !done && error.is_none() && started.elapsed() < timeout {
        if let Err(e) = runtime.run_timers() {
            error = Some(e.to_string());
        }
        for line in runtime.take_output() {
            let Ok(serde_json::Value::Array(report)) = serde_json::from_str::<serde_json::Value>(&line) else {
                continue;
            };
            match report.first().and_then(|kind| kind.as_str()) {
                Some("test") => {
                    let name = report.get(1).and_then(|n| n.as_str()).unwrap_or_default().to_owned();
                    let status = report.get(2).and_then(|s| s.as_u64()).and_then(|s| STATUSES.get(s as usize)).unwrap_or(&"FAIL");
                    let message = report.get(3).and_then(|m| m.as_str()).unwrap_or_default().replace('\n', " ");
                    results.push((name, (*status).to_owned(), message));
                }
                Some("done") => done = true,
                _ => {}
            }
        }
        if !done {
            std::thread::sleep(Duration::from_millis(1));
        }
    }
    let _ = stop.send(());
    watchdog.join().unwrap();
    if results.is_empty() {
        let message = error.unwrap_or_else(|| "the harness reported nothing".into());
        let name = file.file_name().unwrap().to_string_lossy().into_owned();
        results.push((name, if done { "FAIL" } else { "TIMEOUT" }.to_owned(), message));
    }
    results
}

/// `test` as a key of [`Results`]: titles with control characters (some of url's) stay on one line
/// of a list.
pub fn key(file: &str, test: &str) -> String {
    let test: String = test.chars().map(|c| if c.is_control() { c.escape_default().to_string() } else { c.to_string() }).collect();
    format!("{file}: {test}")
}

/// Checks `results` against the tests `list` expects to fail: a test failing that isn't listed,
/// or passing that is, fails. With `update`, writes the list anew under `header` instead.
pub fn check(results: &Results, list: &Path, header: &str, update: bool) {
    let failing: BTreeSet<&String> = results.iter().filter(|(_, (status, _))| status != "PASS").map(|(key, _)| key).collect();
    if update {
        let mut text = String::from(header);
        text.extend(failing.iter().map(|key| format!("{key}\n")));
        std::fs::write(list, text).unwrap();
        return;
    }
    let expected: BTreeSet<String> =
        std::fs::read_to_string(list).unwrap_or_default().lines().filter(|line| !line.starts_with('#')).map(str::to_owned).collect();
    let newly_failing: Vec<String> =
        failing.iter().filter(|key| !expected.contains(**key)).map(|key| format!("{key}: {} {}", results[*key].0, results[*key].1)).collect();
    let newly_passing: Vec<&String> = expected.iter().filter(|key| results.get(*key).is_some_and(|(status, _)| status == "PASS")).collect();
    assert!(
        newly_failing.is_empty() && newly_passing.is_empty(),
        "failing, not expected to:\n  {}\npassing, expected to fail (take them off the list, or run with the update variable set):\n  {}",
        newly_failing.join("\n  "),
        newly_passing.iter().map(|k| k.as_str()).collect::<Vec<_>>().join("\n  ")
    );
}

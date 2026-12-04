# Contract tests

What every host's natives must do alike (`NATIVES.md`), as plain JavaScript tests that each host runs in its own engine: the Rust runtime here (`runtime/tests/contract.rs`), Glyphs on JavaScriptCore. A difference between the hosts shows as a test that fails in one of them.

The tests use testharness.js (`resources/testharness.js`, from the web-platform-tests, BSD-3-Clause, `resources/LICENSE-testharness.md`), and cover timers, encoding and cloning, storage, files, `fetch()` and `XMLHttpRequest`, WebSockets, `EventSource`, compression, URLs, channels and ports, Web Locks, workers and modules. They don't cover the canvas, which the web-platform-tests do.

## Running them in a host

1. Start the contract server, `node tests/contract/server.mjs` (Node 20 or newer, no dependencies). Its first line is its address as JSON, `{"http": "http://127.0.0.1:<port>", "ws": "ws://127.0.0.1:<port>"}`; it serves until stopped. `server.mjs` says what it serves.
2. For each `*.any.js` file, in a new script realm:
   - make the script's file the test file, so what it starts (`new Worker('resources/worker.js')`) or imports is found next to it, and give it storage of its own (`navigator.storage`, `localStorage`), as scripts have;
   - evaluate `globalThis.CONTRACT = <the server's address>`;
   - evaluate testharness.js, with its check for a window, `if ('document' in global_scope) {`, made `if (false) {`: scripts have a DOM, which would make it wait for a load event;
   - evaluate a reporter, which prints each result, e.g. `add_completion_callback((tests, status) => { for (const test of tests) console.log(JSON.stringify(['test', test.name, test.status, test.message])); console.log(JSON.stringify(['done', status.status])) })`;
   - evaluate the test file, then run the script's timers and work until the reporter says `done`, or 10 seconds passed.
3. A test's key is `<file>: <title>`. Compare the failing ones with the host's own list of expected failures: a test failing that isn't listed, or passing that is, fails the run.

The Rust runtime's list is `runtime/tests/contract-expected-failures.txt`. Run its tests with `cargo test -p scriptographer-runtime --test contract`; `CONTRACT_UPDATE=1` writes its list anew, `CONTRACT_FILTER=fetch` runs only the files with `fetch` in their name and prints each result.

## Adding tests

A test checks what scripts see, as the standard or `NATIVES.md` says, never one host's quirk. A test one host can't pass goes on that host's list, with the reason in its runner or commit.

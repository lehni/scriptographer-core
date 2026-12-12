//! Scriptographer's `Dialog` and `Palette`: the script asks, the host answers, the script goes on
//! with it.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::cell::RefCell;
use std::rc::Rc;

use scriptographer_runtime::{Engine, Modifiers, MouseEvent, PaletteEvent, Runtime};
use serde_json::{Value, json};

/// Runs `script` with dialogs answered by `answers`, in turn. Returns the questions and the output.
fn run<E: Engine>(script: &str, answers: Vec<Value>) -> (Vec<Value>, Vec<String>) {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let questions = Rc::new(RefCell::new(Vec::new()));
    let (asked, mut answers) = (questions.clone(), answers.into_iter());
    runtime.set_ask(Box::new(move |question| {
        asked.borrow_mut().push(question);
        Ok(answers.next().unwrap_or(Value::Null))
    }));
    runtime.execute(&scope, script).unwrap();
    let questions = questions.borrow().clone();
    (questions, runtime.take_output())
}

fn alert_and_confirm_ask_and_wait<E: Engine>() {
    let (questions, output) = run::<E>("Dialog.alert('Done.')\nconsole.log(Dialog.confirm('Circles', 'Draw them?'))", vec![json!(true), json!(true)]);
    assert_eq!(
        questions,
        [
            json!({"type": "alert", "title": "Scriptographer", "message": "Done."}),
            json!({"type": "confirm", "title": "Circles", "message": "Draw them?"})
        ]
    );
    assert_eq!(output, ["true"]);
}

fn file_dialogs_return_local_files<E: Engine>() {
    let script = "(async () => {\n\
        const file = await Dialog.openFile({ path: '/tmp/in.svg' })\n\
        console.log(file instanceof LocalFile, file.path)\n\
        console.log(await Dialog.saveFile())\n\
        console.log((await Dialog.chooseDirectory({ path: new LocalFile('/tmp') })).path)\n\
        console.log((await Dialog.openFiles({ types: { Text: 'txt' } })).map(file => file.name).join())\n\
    })()";
    let answers = vec![json!("/tmp/b.svg"), Value::Null, json!("/tmp/out"), json!(["/tmp/a.txt", "/tmp/b.txt"])];
    let (questions, output) = run::<E>(script, answers);
    assert_eq!(
        questions,
        [
            json!({"type": "openFile", "path": "/tmp", "filters": []}),
            json!({"type": "saveFile", "path": null, "filters": []}),
            json!({"type": "chooseDirectory", "path": "/tmp", "filters": []}),
            json!({"type": "openFiles", "path": null, "filters": [["Text", ["txt"]]]})
        ]
    );
    assert_eq!(output, ["true /tmp/b.svg", "null", "/tmp/out", "a.txt,b.txt"], "a cancelled dialog gives null");
    assert_eq!(questions[0]["path"], "/tmp", "open dialogs start in the file's directory");
}

fn file_dialogs_take_file_types<E: Engine>() {
    let script = "Dialog.openFile({ types: { Text: ['txt', '*.text'], SVG: 'svg', 'All Files': '*' } })\n\
        Dialog.saveFile({ types: ['Text Files (*.txt)', '*.txt;*.text', 'All Files', '*.*', '*.svg'] })\n\
        Dialog.openFile({ types: { SVG: 'svg' } })";
    let (questions, _) = run::<E>(script, vec![Value::Null, Value::Null, Value::Null]);
    assert_eq!(questions[2]["filters"], json!([["SVG", ["svg"]]]), "every file only when the script says");
    assert_eq!(questions[0]["filters"], json!([["Text", ["txt", "text"]], ["SVG", ["svg"]], ["All Files", []]]), "in the order written");
    assert_eq!(
        questions[1]["filters"],
        json!([["Text Files (*.txt)", ["txt", "text"]], ["*.svg", ["svg"]], ["All Files", []]]),
        "Scriptographer's pairs, a lone pattern its own label, every file last"
    );
}

fn pickers_give_handles<E: Engine>(name: &str) {
    let folder = std::env::temp_dir().join(format!("scriptographer-pickers-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join("in.txt"), "inside").unwrap();
    let path = |name: &str| folder.join(name).to_string_lossy().into_owned();
    let script = "(async () => { try {\n\
        const [file] = await showOpenFilePicker({ types: [{ description: 'Text', accept: { 'text/plain': ['.txt', '.text'] } }] })\n\
        const got = await file.getFile()\n\
        console.log(file instanceof FileSystemFileHandle, file instanceof FileSystemHandle, file.kind, file.name, got instanceof File, got.type, await got.text())\n\
        console.log((await showOpenFilePicker({ multiple: true })).map(h => h.name).join())\n\
        try { await showOpenFilePicker() } catch (e) { console.log(e.name) }\n\
        const directory = await showDirectoryPicker({ startIn: file })\n\
        console.log(directory.kind, await directory.queryPermission(), await file.isSameEntry(await directory.getFileHandle('in.txt')))\n\
        const saved = await showSaveFilePicker({ suggestedName: 'out.txt', startIn: directory, excludeAcceptAllOption: true, types: [{ accept: { 'text/plain': '.txt' } }] })\n\
        const stream = await saved.createWritable()\n\
        await stream.write('hello')\n\
        console.log(JSON.stringify(await (await saved.getFile()).text()))\n\
        await stream.seek(0)\n\
        await stream.write(new Blob(['J']))\n\
        await stream.write({ type: 'write', position: 5, data: new TextEncoder().encode('!?') })\n\
        await stream.truncate(6)\n\
        await stream.close()\n\
        try { await stream.write('more') } catch (e) { console.log(e.name) }\n\
        console.log(await (await saved.getFile()).text())\n\
        const sub = await directory.getDirectoryHandle('sub', { create: true })\n\
        const inner = await sub.getFileHandle('inner.txt', { create: true })\n\
        console.log((await directory.resolve(inner)).join('/'), await sub.resolve(file))\n\
        const names = []\n\
        for await (const [name, handle] of directory) names.push(name + ':' + handle.kind)\n\
        console.log(names.join(), (await directory.keys().next()).value)\n\
        for (const [method, name] of [['getFileHandle', 'missing'], ['getFileHandle', 'sub'], ['getDirectoryHandle', '../x']])\n\
            try { await directory[method](name) } catch (e) { console.log(e.name) }\n\
        try { await directory.removeEntry('sub') } catch (e) { console.log(e.name) }\n\
        await directory.removeEntry('sub', { recursive: true })\n\
        console.log(await (await LocalFile.from(saved)).text(), (await LocalFile.from(directory)).isDirectory, LocalFile.from(saved) instanceof Promise)\n\
        try { new FileSystemFileHandle() } catch (e) { console.log(e.name) }\n\
    } catch (e) { console.log('error', e.name, e.message) } })()";
    let answers = vec![json!(path("in.txt")), json!([path("in.txt"), path("out.txt")]), Value::Null, json!(path("")), json!(path("out.txt"))];
    let (questions, output) = run::<E>(script, answers);
    assert_eq!(
        questions[0],
        json!({"type": "openFile", "path": null, "filters": [["Text", ["txt", "text"]], ["All Files", []]]}),
        "the file types, and every file unless left out"
    );
    assert_eq!(questions[1]["type"], "openFiles");
    assert_eq!(questions[3]["path"], json!(path("").trim_end_matches('/')), "startIn a file: its directory");
    assert_eq!(questions[4], json!({"type": "saveFile", "path": path("out.txt"), "filters": [[".txt", ["txt"]]]}), "suggestedName in startIn");
    assert_eq!(
        output,
        [
            "true true file in.txt true text/plain inside",
            "in.txt,out.txt",
            "AbortError",
            "directory granted true",
            "\"\"",
            "TypeError",
            "Jello!",
            "sub/inner.txt null",
            "in.txt:file,out.txt:file,sub:directory in.txt",
            "NotFoundError",
            "TypeMismatchError",
            "TypeError",
            "InvalidModificationError",
            "Jello! true true",
            "TypeError"
        ],
        "the stream writes on close"
    );
    std::fs::remove_dir_all(&folder).unwrap();
}

fn palettes_can_be_subclassed<E: Engine>() {
    let script = "class Mine extends Palette { get count() { return Object.keys(this.components).length } }\n\
        const palette = new Mine('Mine', { size: { type: 'number', value: 1 } })\n\
        console.log(palette instanceof Mine, palette instanceof Palette, palette.count, palette.title)";
    let (_, output) = run::<E>(script, vec![]);
    assert_eq!(output, ["true true 1 Mine"]);
}

fn choose_color_is_a_prompt_with_one_color<E: Engine>() {
    let script = "console.log(Dialog.chooseColor(new Color('red')).green, Dialog.chooseColor())";
    let (questions, output) = run::<E>(script, vec![json!({"color": "#00ff00"}), Value::Null]);
    assert_eq!(
        questions[0],
        json!({"type": "prompt", "title": "Scriptographer", "components": [{"name": "color", "type": "color", "value": "#ff0000"}]})
    );
    assert_eq!(output, ["1 null"]);
}

fn prompt_returns_the_values<E: Engine>() {
    let script = "var values = { radius: 10 }\n\
        var result = Dialog.prompt('Circles', {\n\
            radius: { type: 'number', label: 'Radius', value: 5 },\n\
            name: { label: 'Name', value: 'circle' },\n\
            fill: { type: 'color', label: 'Fill', value: new Color('red') },\n\
            mode: { label: 'Mode', options: ['one', 'many'], value: 'one' }\n\
        }, values)\n\
        console.log(result === values, values.radius, values.name, values.fill.green, values.mode)";
    let answer = json!({"radius": 20, "name": "dot", "fill": "#00ff00", "mode": "many"});
    let (questions, output) = run::<E>(script, vec![answer]);
    assert_eq!(
        questions[0],
        json!({"type": "prompt", "title": "Circles", "components": [
            {"name": "radius", "type": "number", "label": "Radius", "value": 10},
            {"name": "name", "type": "string", "label": "Name", "value": "circle"},
            {"name": "fill", "type": "color", "label": "Fill", "value": "#ff0000"},
            {"name": "mode", "type": "list", "label": "Mode", "options": ["one", "many"], "value": "one"}
        ]})
    );
    assert_eq!(output, ["true 20 dot 1 many"]);
}

fn a_cancelled_prompt_returns_null<E: Engine>() {
    let (_, output) = run::<E>("console.log(Dialog.prompt('Circles', { radius: { value: 5 } }))", vec![Value::Null]);
    assert_eq!(output, ["null"]);
}

fn without_a_host_dialogs_throw<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let error = runtime.execute(&scope, "Dialog.alert('Hi')").unwrap_err();
    assert!(error.to_string().contains("Dialogs need the desktop app"), "{error}");
}

fn palettes_report_and_take_what_the_user_does<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let script = "var values = { radius: 10 }\n\
        var palette = new Palette('Circles', {\n\
            radius: { type: 'number', label: 'Radius', onChange: function(value) { console.log('radius', value, values.radius) } },\n\
            draw: { type: 'button', value: 'Draw', onClick: function() { console.log('draw', values.radius) } }\n\
        }, values)\n\
        palette.onChange = function(component) { console.log('changed', component.name, component.value, component.label) }";
    runtime.execute(&scope, script).unwrap();
    let palettes = runtime.take_palettes(&scope).unwrap();
    assert_eq!(
        palettes,
        [json!({"id": 1, "title": "Circles", "components": [
            {"name": "radius", "type": "number", "label": "Radius", "value": 10},
            {"name": "draw", "type": "button", "value": "Draw"}
        ]})]
    );
    assert!(runtime.take_palettes(&scope).unwrap().is_empty(), "reported once, until it changes");
    runtime.palette_event(&scope, 1, PaletteEvent::Change("radius".into(), json!(20))).unwrap();
    runtime.palette_event(&scope, 1, PaletteEvent::Click("draw".into())).unwrap();
    assert_eq!(runtime.take_output(), ["radius 20 20", "changed radius 20 Radius", "draw 20"]);
    runtime.execute(&scope, "project.activeLayer.data.x = 1").unwrap();
    assert!(runtime.take_palettes(&scope).unwrap().is_empty(), "the change came from the panel");
    assert!(runtime.has_palettes(&scope));
    runtime.palette_event(&scope, 1, PaletteEvent::Close).unwrap();
    assert!(!runtime.has_palettes(&scope));
}

fn what_the_script_changes_shows_in_the_palette<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    // Stepped time, from the start:
    runtime.set_time(0.0);
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    runtime.execute(&scope, "var values = {}\nnew Palette('P', { size: { value: 1 } }, values)\nfunction onFrame() { values.size = 2 }").unwrap();
    assert_eq!(runtime.take_palettes(&scope).unwrap()[0]["components"][0]["value"], 1);
    runtime.set_time(20.0);
    runtime.run_timers().unwrap();
    assert_eq!(runtime.take_palettes(&scope).unwrap()[0]["components"][0]["value"], 2);
}

fn what_the_script_changes_in_a_component_shows_too<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let script = "var palette = new Palette('P', {\n\
            mode: { options: ['a', 'b'], value: 'a' },\n\
            lock: { type: 'button', value: 'Lock', onClick: function() {\n\
                palette.components.mode.enabled = false\n\
                palette.components.mode.options = ['a', 'b', 'c']\n\
            } }\n\
        })";
    runtime.execute(&scope, script).unwrap();
    runtime.take_palettes(&scope).unwrap();
    runtime.palette_event(&scope, 1, PaletteEvent::Click("lock".into())).unwrap();
    let mode = &runtime.take_palettes(&scope).unwrap()[0]["components"][0];
    assert_eq!(mode["enabled"], false);
    assert_eq!(mode["options"], json!(["a", "b", "c"]));
}

fn a_value_the_user_sets_is_no_longer_mixed<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    runtime.execute(&scope, "globalThis.palette = new Palette('P', { width: { type: 'number', value: 10, mixed: true } })").unwrap();
    assert_eq!(runtime.take_palettes(&scope).unwrap()[0]["components"][0]["mixed"], true);
    runtime.palette_event(&scope, 1, PaletteEvent::Change("width".into(), json!(20))).unwrap();
    runtime.execute(&scope, "console.log(palette.components.width.mixed)").unwrap();
    assert_eq!(runtime.take_output(), ["false"]);
    assert!(runtime.take_palettes(&scope).unwrap().is_empty(), "the panel shows it already");
    runtime.execute(&scope, "palette.components.width.mixed = true").unwrap();
    assert_eq!(runtime.take_palettes(&scope).unwrap()[0]["components"][0]["mixed"], true, "the script mixes it again");
}

fn groups_hold_components_in_rows_and_sections<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let script = "var values = { x: 1 }\n\
        globalThis.palette = new Palette('Transform', {\n\
            position: { type: 'group', title: 'Position', content: {\n\
                row: { direction: 'row', content: {\n\
                    x: { type: 'number', label: 'X', onChange: function(value) { console.log('x', value, values.x) } },\n\
                    y: { type: 'number', label: 'Y', value: 2 }\n\
                } }\n\
            } }\n\
        }, values)\n\
        palette.components.position.content.row.content.y.onChange = function(value) { palette.reset() }";
    runtime.execute(&scope, script).unwrap();
    assert_eq!(
        runtime.take_palettes(&scope).unwrap()[0]["components"],
        json!([{"name": "position", "type": "group", "title": "Position", "content": [
            {"name": "row", "type": "group", "direction": "row", "content": [
                {"name": "x", "type": "number", "label": "X", "value": 1},
                {"name": "y", "type": "number", "label": "Y", "value": 2}
            ]}
        ]}])
    );
    runtime.palette_event(&scope, 1, PaletteEvent::Change("x".into(), json!(5))).unwrap();
    assert_eq!(runtime.take_output(), ["x 5 5"], "the values of grouped components are the palette's");
    runtime.palette_event(&scope, 1, PaletteEvent::Collapse("position".into(), true)).unwrap();
    assert!(runtime.take_palettes(&scope).unwrap().is_empty(), "the panel folded it already");
    runtime.execute(&scope, "console.log(palette.components.position.collapsed)").unwrap();
    assert_eq!(runtime.take_output(), ["true"]);
    runtime.palette_event(&scope, 1, PaletteEvent::Change("y".into(), json!(3))).unwrap();
    let position = &runtime.take_palettes(&scope).unwrap()[0]["components"][0];
    assert_eq!(position["collapsed"], true, "it stays folded");
    assert_eq!(position["content"][0]["content"][1]["value"], 2, "reset reaches grouped components");
}

fn canvas_components_draw_and_take_the_pointer<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let script = "globalThis.palette = new Palette('Ramp', {\n\
            ramp: { type: 'canvas', height: 10,\n\
                onDraw: function(event) {\n\
                    console.log('draw', event.size.width, event.size.height, event.pixelRatio)\n\
                    event.context.fillStyle = '#ff0000'\n\
                    event.context.fillRect(0, 0, 1, 1)\n\
                },\n\
                onPointer: function(event) { console.log(event.type, event.point.x, event.point.y, event.modifiers.shift, event.count) }\n\
            }\n\
        })";
    runtime.execute(&scope, script).unwrap();
    assert!(runtime.take_canvas(&scope, 1, "ramp").unwrap().is_none(), "nothing to draw before its size is known");
    let resize = PaletteEvent::Resize { name: "ramp".into(), width: 20.0, height: 10.0, pixel_ratio: 2.0 };
    runtime.palette_event(&scope, 1, resize).unwrap();
    let image = runtime.take_canvas(&scope, 1, "ramp").unwrap().unwrap();
    assert_eq!((image.width(), image.height()), (40, 20), "in device pixels");
    assert_eq!(image.rgba()[..4], [255, 0, 0, 255], "drawn in points, scaled to the pixel ratio");
    assert_eq!(image.rgba()[40 * 4 * 3..40 * 4 * 3 + 4], [0, 0, 0, 0]);
    assert_eq!(runtime.take_output(), ["draw 20 10 2"]);
    let pointer = |event, count| PaletteEvent::Pointer {
        name: "ramp".into(),
        event,
        point: (5.0, 3.0),
        modifiers: Modifiers { shift: true, ..Modifiers::default() },
        count,
    };
    for (event, count) in [(MouseEvent::Move, 0), (MouseEvent::Down, 2), (MouseEvent::Move, 0), (MouseEvent::Up, 0)] {
        runtime.palette_event(&scope, 1, pointer(event, count)).unwrap();
    }
    assert_eq!(runtime.take_output(), ["move 5 3 true 0", "down 5 3 true 2", "drag 5 3 true 0", "up 5 3 true 0"]);
    let revision = |runtime: &mut Runtime<E>| runtime.take_palettes(&scope).unwrap()[0]["components"][0]["revision"].clone();
    assert_eq!(revision(&mut runtime), Value::Null);
    runtime.execute(&scope, "palette.components.ramp.draw()").unwrap();
    assert_eq!(revision(&mut runtime), 1, "draw() tells the host to take it again");
}

fn palette_menus_and_reset<E: Engine>() {
    let mut runtime = Runtime::<E>::new().unwrap();
    let scope = runtime.create_scope(400.0, 300.0).unwrap();
    let script = "var values = { size: 5 }\n\
        var palette = new Palette('P', {\n\
            size: { type: 'number', label: 'Size', value: 1, units: 'point' },\n\
            line: { type: 'menu-separator' },\n\
            reset: { label: 'Reset', onSelect: function() { palette.reset(); console.log('reset', values.size, palette.components.size.value) } }\n\
        }, values)\n\
        globalThis.resetClosed = function() { values.size = 9; palette.reset(); console.log('closed', values.size) }";
    runtime.execute(&scope, script).unwrap();
    let components = &runtime.take_palettes(&scope).unwrap()[0]["components"];
    assert_eq!(components[0]["value"], 5, "the values given win over the definition's");
    assert_eq!(components[0]["steppers"], true, "a number with units has steppers");
    assert_eq!(components[2]["type"], "menu-entry", "onSelect makes a menu entry");
    runtime.palette_event(&scope, 1, PaletteEvent::Click("reset".into())).unwrap();
    assert_eq!(runtime.take_output(), ["reset 1 1"], "back to the value it was defined with");
    assert_eq!(runtime.take_palettes(&scope).unwrap()[0]["components"][0]["value"], 1, "and the palette shows it");
    runtime.palette_event(&scope, 1, PaletteEvent::Close).unwrap();
    runtime.execute(&scope, "resetClosed()").unwrap();
    assert_eq!(runtime.take_output(), ["closed 1"], "a closed palette resets too");
}

macro_rules! engine_tests {
    ($module:ident, $engine:ty) => {
        mod $module {
            #[test]
            fn a_value_the_user_sets_is_no_longer_mixed() {
                super::a_value_the_user_sets_is_no_longer_mixed::<$engine>();
            }

            #[test]
            fn groups_hold_components_in_rows_and_sections() {
                super::groups_hold_components_in_rows_and_sections::<$engine>();
            }

            #[test]
            fn canvas_components_draw_and_take_the_pointer() {
                super::canvas_components_draw_and_take_the_pointer::<$engine>();
            }

            #[test]
            fn palette_menus_and_reset() {
                super::palette_menus_and_reset::<$engine>();
            }

            #[test]
            fn alert_and_confirm_ask_and_wait() {
                super::alert_and_confirm_ask_and_wait::<$engine>();
            }

            #[test]
            fn file_dialogs_return_local_files() {
                super::file_dialogs_return_local_files::<$engine>();
            }

            #[test]
            fn pickers_give_handles() {
                super::pickers_give_handles::<$engine>(stringify!($module));
            }

            #[test]
            fn file_dialogs_take_file_types() {
                super::file_dialogs_take_file_types::<$engine>();
            }

            #[test]
            fn palettes_can_be_subclassed() {
                super::palettes_can_be_subclassed::<$engine>();
            }

            #[test]
            fn choose_color_is_a_prompt_with_one_color() {
                super::choose_color_is_a_prompt_with_one_color::<$engine>();
            }

            #[test]
            fn prompt_returns_the_values() {
                super::prompt_returns_the_values::<$engine>();
            }

            #[test]
            fn a_cancelled_prompt_returns_null() {
                super::a_cancelled_prompt_returns_null::<$engine>();
            }

            #[test]
            fn palettes_report_and_take_what_the_user_does() {
                super::palettes_report_and_take_what_the_user_does::<$engine>();
            }

            #[test]
            fn what_the_script_changes_shows_in_the_palette() {
                super::what_the_script_changes_shows_in_the_palette::<$engine>();
            }

            #[test]
            fn what_the_script_changes_in_a_component_shows_too() {
                super::what_the_script_changes_in_a_component_shows_too::<$engine>();
            }

            #[test]
            fn without_a_host_dialogs_throw() {
                super::without_a_host_dialogs_throw::<$engine>();
            }
        }
    };
}

#[cfg(all(feature = "v8", not(target_arch = "wasm32")))]
engine_tests!(v8, scriptographer_runtime::V8);
#[cfg(feature = "boa")]
engine_tests!(boa, scriptographer_runtime::Boa);

//! Scriptographer's `Palette` (core's `src/palette.js`), a panel that stays open while the script
//! runs. The host shows the palettes [`Runtime::take_palettes`] reports, and sends what the user
//! does with [`Runtime::palette_event`]. It shows what a canvas component draws with
//! [`Runtime::take_canvas`].

use serde_json::Value as Json;

use crate::overlay::Image;
use crate::{Engine, Error, Modifiers, MouseEvent, Runtime, Scope, Value, dialog};

/// What the user did in a palette.
#[derive(Clone, Debug, PartialEq)]
pub enum PaletteEvent {
    /// Changed a component's value.
    Change(String, Json),
    /// Folded a group (`true`) or opened it.
    Collapse(String, bool),
    /// Clicked a button, or picked a menu entry.
    Click(String),
    /// Closed the palette.
    Close,
    /// Laid out a canvas component at a size in points, with its device pixels per point. The
    /// host takes the canvas again after each.
    Resize { name: String, width: f64, height: f64, pixel_ratio: f64 },
    /// The pointer in a canvas component, at `point` in its points, with the clicks counted on a
    /// `Down` (2 for a double-click).
    Pointer { name: String, event: MouseEvent, point: (f64, f64), modifiers: Modifiers, count: u32 },
}

impl<E: Engine> Runtime<E> {
    /// The palettes of the script in `scope` that are new or changed since the last call, each as
    /// `{id, title, components}` with the components as `Dialog.prompt` describes them, their
    /// values the current ones.
    pub fn take_palettes(&mut self, scope: &Scope<E::Handle>) -> Result<Vec<Json>, Error> {
        let palettes = self.call_bundle("takePalettes", scope, Vec::new())?;
        Ok(match palettes {
            Json::Array(palettes) => palettes,
            _ => Vec::new(),
        })
    }

    /// Whether the script in `scope` has palettes open.
    pub fn has_palettes(&mut self, scope: &Scope<E::Handle>) -> bool {
        self.call_bundle("hasPalettes", scope, Vec::new()).is_ok_and(|open| open == Json::Bool(true))
    }

    /// What the user did in palette `id` of the script in `scope`.
    pub fn palette_event(&mut self, scope: &Scope<E::Handle>, id: u64, event: PaletteEvent) -> Result<(), Error> {
        let (kind, name, value) = match event {
            PaletteEvent::Change(name, value) => ("change", name, value),
            PaletteEvent::Collapse(name, collapsed) => ("collapse", name, Json::Bool(collapsed)),
            PaletteEvent::Click(name) => ("click", name, Json::Null),
            PaletteEvent::Close => ("close", String::new(), Json::Null),
            PaletteEvent::Resize { name, width, height, pixel_ratio } => {
                ("resize", name, serde_json::json!({ "width": width, "height": height, "pixelRatio": pixel_ratio }))
            }
            PaletteEvent::Pointer { name, event, point, modifiers, count } => {
                let kind = match event {
                    MouseEvent::Down => "down",
                    MouseEvent::Move => "move",
                    MouseEvent::Up => "up",
                };
                let Modifiers { shift, control, alt, meta } = modifiers;
                let modifiers = serde_json::json!({ "shift": shift, "control": control, "alt": alt, "meta": meta });
                ("pointer", name, serde_json::json!({ "type": kind, "x": point.0, "y": point.1, "modifiers": modifiers, "count": count }))
            }
        };
        self.call_bundle("handlePaletteEvent", scope, vec![Json::from(id), Json::from(kind), Json::from(name), value]).map(|_| ())
    }

    /// What the canvas component `name` of palette `id` draws, at the size the last
    /// [`PaletteEvent::Resize`] gave it, its `onDraw` run for it. None before that. The host takes
    /// it after each resize, and when the component's `revision` changes in what
    /// [`Runtime::take_palettes`] reports.
    pub fn take_canvas(&mut self, scope: &Scope<E::Handle>, id: u64, name: &str) -> Result<Option<Image>, Error> {
        self.engine.with_call(|call| {
            let args = [Value::Js(scope.0.clone()), Value::Number(id as f64), Value::String(name.into())];
            match crate::call_bundle(call, "takeCanvas", &args)? {
                Value::Null | Value::Undefined => Ok(None),
                drawn => Ok(Some(Image::new(crate::bitmap::pixels(call, &drawn)?))),
            }
        })
    }

    /// Calls the function `name` the bundle gave the runtime with `scope` and `args`, these as
    /// JSON both ways.
    fn call_bundle(&mut self, name: &str, scope: &Scope<E::Handle>, args: Vec<Json>) -> Result<Json, Error> {
        self.engine.with_call(|call| {
            let globals = dialog::globals(call)?;
            let args = std::iter::once(Ok(Value::Js(scope.0.clone())))
                .chain(args.iter().map(|arg| dialog::from_json(call, &globals, arg)))
                .collect::<Result<Vec<Value<E::Handle>>, _>>()?;
            let result = crate::call_bundle(call, name, &args)?;
            dialog::to_json(call, &globals, &result)
        })
    }
}

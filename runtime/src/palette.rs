//! Scriptographer's `Palette` (core's `src/palette.js`), a panel that stays open while the script
//! runs. The host shows the palettes [`Runtime::take_palettes`] reports, and sends what the user
//! does with [`Runtime::palette_event`].

use serde_json::Value as Json;

use crate::{Engine, Error, Runtime, Scope, Value, dialog};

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
        };
        self.call_bundle("handlePaletteEvent", scope, vec![Json::from(id), Json::from(kind), Json::from(name), value]).map(|_| ())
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

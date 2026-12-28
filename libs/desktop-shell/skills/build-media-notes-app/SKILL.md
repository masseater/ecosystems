---
name: build-media-notes-app
description: Use when building or changing a desktop app on @r_masseater/desktop-shell where a person opens a YouTube, niconico or SoundCloud link or a local media file, marks a time range of it, saves that range with the app's own data, and lets an AI read the saved data over the app's built-in MCP server. Covers the media-notes screen (open bar, player, timeline, range readout, saving the selected range, copying the MCP command) and the media-notes Rust crate (its state, commands, SQLite store and MCP tool results). Also use when the player stays blank, opening a link or file is refused, or a saved range does not clear.
---

# build-media-notes-app

## 前提

- <skill:@r_masseater/desktop-shell#set-up-desktop-app>
- [Screen entry](../../src/desktop-media-notes.ts)
- [Protocol](../../src/media-notes/media-protocol.ts)
- [Shared state](../../src/notes/media-notes.ts)
- [Command results](../../src/media-notes/settled.ts)
- [Range](../../src/select-range/range.ts)
- [Media stage](../../src/media-stage/media-stage.ts)
- [Players](../../src/play-media/play-media.ts)
- [Crate entry](../../native/media-notes/src/lib.rs)
- [App state](../../native/media-notes/src/media_notes.rs)
- [Open commands](../../native/media-notes/src/open_media/mod.rs)
- [Store](../../native/media-notes/src/db/store.rs)
- [MCP results](../../native/media-notes/src/mcp.rs)
- [MCP server](../../native/desktop-shell/src/serve_tools/mod.rs)

A media-notes app is a desktop-shell app with two more parts. The `media-notes` crate answers the screen's commands `open_link`, `open_file`, `choose_file` and `mcp_access` and stores the app's notes. The `@r_masseater/desktop-shell/media-notes` entry holds the screen as Effect UI components: `MediaNotes` keeps the opened media and the selected range and shares them, the player and the timeline read it, and the app adds only what it saves about a range and how it shows the saved ranges.

## Setup

Add the screen's peers and the crate:

```sh
vp add @r_masseater/dorvelin lucide niconico-embed-player
```

```toml
[dependencies]
desktop-shell = { path = "../node_modules/@r_masseater/desktop-shell/native/desktop-shell" }
media-notes = { path = "../node_modules/@r_masseater/desktop-shell/native/media-notes" }
rmcp = { version = "=3.13.0", features = ["macros", "server", "transport-streamable-http-server"] }
serde = { version = "1", features = ["derive"] }
tauri = { version = "2", features = ["protocol-asset"] }
```

Pin `rmcp` to the version the crates use, so the app's tool server satisfies the `ServerHandler` bound of `mcp_router`.

The players need the sites' own scripts in `index.html`, before the screen's module script. Leave out the script of a site the app does not open:

```html
<script src="https://www.youtube.com/iframe_api"></script>
<script src="https://w.soundcloud.com/player/api.js"></script>
```

A local file plays through Tauri's asset protocol, so an app that opens files sets `"app": { "security": { "assetProtocol": { "enable": true } } }` in `tauri.conf.json`. Leave its `scope` empty: `open_file` and `choose_file` allow each opened file at run time.

## Core Patterns

### Give the commands their state

```rust
use desktop_shell::{Setup, Shell, builder, open_window, screen_port, traced_commands};
use media_notes::{Setting, Site, choose_file, mcp_access, media_notes, open_file, open_link};
use tauri::Manager;

const CAPABILITY: &str = include_str!("../capabilities/default.json");
const SITES: &[Site] = &[Site::Youtube, Site::Niconico, Site::Soundcloud, Site::File];
const MCP_PORT: u16 = 47_232;

pub fn run() {
    let port = screen_port(47_231).expect("a port for the screen");
    builder(&Shell { name: "Sketchbook", window: "main", port })
        .invoke_handler(traced_commands(tauri::generate_handler![
            open_link,
            open_file,
            choose_file,
            mcp_access
        ]))
        .setup(move |app| -> Setup {
            let data = app.path().app_data_dir()?;
            app.manage(media_notes(&Setting {
                name: "Sketchbook",
                version: env!("CARGO_PKG_VERSION"),
                data: &data,
                sites: SITES,
                port: MCP_PORT,
            })?);
            open_window(app, port, CAPABILITY)
        })
        .run(tauri::generate_context!())
        .expect("Sketchbook stopped");
}
```

- `media_notes` builds the HTTP client that looks up titles and artists, keeps `sites`, and reads or creates the MCP token in `data/mcp-token` (readable by the owner only). Manage it before the window opens: each command takes it as `State<MediaNotes>`.
- `sites` decides what opens. `open_link` refuses links of other sites with `開けるリンクではありません`, and without `Site::File` the file commands refuse with `このアプリはファイルを開けません`.
- `open_link` takes a video of YouTube or niconico and a track of SoundCloud, private share links (`…/<track>/s-…`) included. It refuses playlists, artist pages and the short links of `on.soundcloud.com`.
- A link opens with the title and artist from the site; when that lookup fails, the title is the media id and the artist is empty. A file is identified by the SHA-256 of its content, so a moved file keeps its notes.

### Store notes per media

```rust
use media_notes::{Outcome, Row, Source, Store, fresh_id, now};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
pub struct Mark {
    pub id: String,
    pub from: f64,
    pub to: f64,
}

pub fn marks(data: &std::path::Path) -> Outcome<Store> {
    Store::open(data, "marks.sqlite", "marks")
}

pub fn save(store: &Store, source: &Source, from: f64, to: f64) -> Outcome<Mark> {
    let mark = Mark { id: fresh_id(), from, to };
    store.put(&Row { id: &mark.id, source, at: now(), value: &mark })?;
    Ok(mark)
}
```

Store what the person marks about a range in structured form, not as free-text comments: these apps leave plain text comments out because FrameJam already covers them. `Store` keeps each value as JSON with its media and time: `list(Some(source))` returns one media's values newest first, `list(None)` every value, `get` and `remove` work by id, and `put` with an existing id replaces the row. `put_unsourced` keeps a value that belongs to no media. Check ids that come from outside with `is_id` before using them.

### Serve the notes to an AI

```rust
use desktop_shell::{mcp_router, serve_mcp};
use media_notes::{Store, answer};
use rmcp::model::CallToolResult;
use rmcp::{tool, tool_router};
use serde_json::json;

#[derive(Clone)]
pub struct Tools {
    store: Store,
}

#[tool_router(server_handler)]
impl Tools {
    #[tool(description = "List every saved mark, newest first")]
    fn list_marks(&self) -> CallToolResult {
        answer(self.store.list::<serde_json::Value>(None).map(|marks| json!({ "marks": marks })))
    }
}

pub fn serve(store: Store, token: String) {
    let router = mcp_router(token, move || Tools { store: store.clone() });
    tauri::async_runtime::spawn(async move {
        if let Err(failure) = serve_mcp(MCP_PORT, router).await {
            tracing::warn!(%failure, "the MCP server stopped");
        }
    });
}
```

Call `serve` in setup with `notes.mcp.token.clone()` from the managed `MediaNotes`. The router answers on `http://127.0.0.1:<port>/mcp` and refuses requests without `Authorization: Bearer <token>`. `answer` turns an object into structured content, any other value into text, and a `Failure` into an error result.

### Lay out the screen

```ts
import {
  CopyMcpCommand,
  MediaNotes,
  MediaStage,
  OpenBar,
  RangeReadout,
  keyOf,
} from "@r_masseater/desktop-shell/media-notes";
import { Option, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { SaveForm } from "./save.ts";

const Screen = Html.component({
  name: "Screen",
  model: Schema.Struct({}),
  message: Schema.Never,
  reads: { notes: MediaNotes },
}).make({
  init: () => ({}),
  update: (step) => step.model,
  view: (html) =>
    html.main.class("screen").children(
      html.div
        .class("bar")
        .children(
          OpenBar(html, { props: { files: true, label: "動画や曲のリンク" } }),
          CopyMcpCommand(html, { props: { name: "sketchbook" } }),
        ),
      Option.match(html.reads.notes.opened, {
        onNone: () => false,
        onSome: ({ media }) => [
          MediaStage(html, { props: { spans: [], hints: [] } }),
          html.div.children(RangeReadout(html, {}), SaveForm(html, { key: keyOf(media.source) })),
        ],
      }),
    ),
});

export const App = Screen.pipe(Component.provide([MediaNotes]));
```

Import `@r_masseater/desktop-shell/media-notes.css` once in the entry module. It styles the parts with their own `--dsh-*` custom properties, which fall back to the app theme variables (`--background`, `--foreground`, `--primary` and the like) and then to light and dark colors of their own.

- `MediaNotes` holds the opened media, the selected range and the half-set start of an `M` press, and shares them. Host it on the root with `Component.provide`; every part reads it, and an app component reads it with `reads: { notes: MediaNotes }` as `h.reads.notes.opened` and `h.reads.notes.range`, both `Option`s.
- `OpenBar` opens a typed link, and with `files` also a chosen or dropped file; it shows the refusal of the last attempt under the field, and when two are opened at once the later one stays. Pass `files` only when the crate's `sites` include `Site::File`.
- `MediaStage` shows the title, the player, the timeline and the key hints, and takes the two keys: `M` sets the start and then the end of the range, `Space` plays and pauses. A drag on the timeline selects a range, a click seeks, and the arrow keys move the play head while the timeline has focus. An `M` press after a drag or a jump starts a new range.
- `spans` draws saved ranges on the timeline: `plain`, `warn` and `faint` in the upper lane, `guess` and `guess-warn` dashed over the media. Give each a stable `key`. `hints` adds the app's own keys to the hint line; give those keys to `HtmlSubscription.shortcuts` in the app's own component, which skips presses typed into a field.
- `CopyMcpCommand` copies `claude mcp add --transport http <name> <url> --header "Authorization: Bearer <token>"` from `mcp_access`.
- An app component keyed by `keyOf(media.source)`, as `SaveForm` above, starts again from `init` whenever another media opens.

### Save the selected range

```ts
import {
  MediaNotes,
  apiFailed,
  mediaNotesMessage,
  rangeSchema,
  savedSchema,
  settledSave,
  sourceSchema,
} from "@r_masseater/desktop-shell/media-notes";
import { Option, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { commands } from "./bindings.ts";

const RangeSchema = rangeSchema();
const MediaNotesMessage = mediaNotesMessage();

export class SaveMark extends Command.Service<SaveMark>()("sketchbook/SaveMark", {
  args: { source: sourceSchema(), range: RangeSchema },
  success: savedSchema(),
  error: apiFailed(),
}) {}

const saving = SaveMark.toLayer(({ source, range }) =>
  settledSave(() => commands.saveMark(source, range.from, range.to)),
);

const SaveFormMessage = UiSchema.TaggedEnum({
  SubmittedSave: {},
  SucceededSaveMark: { range: RangeSchema },
  FailedSaveMark: { message: Schema.String },
});

export const SaveForm = Html.component({
  name: "SaveForm",
  model: Schema.Struct({ refusal: Schema.Option(Schema.String) }),
  message: SaveFormMessage,
  reads: { notes: MediaNotes },
})
  .make({
    init: () => ({ refusal: Option.none() }),
    update: {
      SubmittedSave: (step) =>
        Option.match(Option.all([step.reads.notes.opened, step.reads.notes.range]), {
          onNone: () => step.model,
          onSome: ([opened, range]) =>
            step.evolve({ refusal: Option.none() }).run(
              SaveMark.make({ source: opened.media.source, range }).pipe(
                Command.match({
                  onSuccess: () => SaveFormMessage.SucceededSaveMark({ range }),
                  onFailure: ({ message }) => SaveFormMessage.FailedSaveMark({ message }),
                }),
              ),
            ),
        }),
      SucceededSaveMark: (step, { range }) =>
        step.send(MediaNotes, MediaNotesMessage.SavedRange({ range })),
      FailedSaveMark: (step, { message }) => step.evolve({ refusal: Option.some(message) }),
    },
    view: (html, { refusal }) => {
      const save = html.button
        .attr("type", "submit")
        .disabled(html.isRunning(SaveMark) || Option.isNone(html.reads.notes.range))
        .children("保存");
      return html.form.on("submit", SaveFormMessage.SubmittedSave()).children(
        save,
        refusal.pipe(
          Option.map((shown) => html.p.attr("role", "alert").children(shown)),
          Option.getOrNull,
        ),
      );
    },
  })
  .pipe(Component.provide(saving));
```

- Send `SavedRange` to `MediaNotes` after the command succeeds. It clears the range and the half-set start of an `M` press, unless the person selected another range meanwhile. A failed save keeps the selection so the person can save again.
- `settledSave(run)` runs a command function generated by tauri-specta (a promise of `{ status: "ok", data }` or `{ status: "error", error: { message } }`), decodes the `id` and `at` of the saved row, and fails with an `ApiFailed` error carrying the command's message. Use `settledAs(decode)` for a command that answers something else and `settled` when the data needs no decoding.

## Common Mistakes

### HIGH: a save that leaves the selection set

Wrong: a save that never tells `MediaNotes`. The range stays selected after the save, and a range saved right after the first `M` press leaves its start set, so the next `M` ends a range from that old point. Send `MediaNotesMessage.SavedRange({ range })` to `MediaNotes` once the save succeeds ([shared state](../../src/notes/media-notes.ts)).

### HIGH: a player that never appears

Without the YouTube iframe API script the YouTube player waits for `onYouTubeIframeAPIReady` forever, and without the SoundCloud widget script the SoundCloud player fails on the missing `SC` global; both leave the stage empty with no message. Load the scripts in `index.html` ([YouTube player](../../src/play-media/youtube.ts), [SoundCloud player](../../src/play-media/soundcloud.ts)).

### HIGH: commands without their state

Registering `open_link` and the others without managing `media_notes(...)` makes each call fail because the `MediaNotes` state is missing, and leaving them out of `generate_handler!` makes `OpenBar` and `CopyMcpCommand` fail with an unknown command. Register all four and manage the state in setup ([open commands](../../native/media-notes/src/open_media/mod.rs)).

### MEDIUM: an MCP port the copied command does not name

`Setting.port` is the port written into the copied `claude mcp add` command, so serve the router on that same port. A different port leaves Claude Code with a URL where nothing answers ([app state](../../native/media-notes/src/media_notes.rs)).

### MEDIUM: per-media state that outlives the media

A draft note kept in a component that is not keyed by the media keeps its value when another media opens. Render that component with `key: keyOf(media.source)` so it starts again from `init`, as the range in `MediaNotes` does ([shared state](../../src/notes/media-notes.ts)).

## Completion

- A YouTube link opens with its title and plays; with files enabled, a dropped `.mp4` plays too.
- `M`, `M` or a drag shows the range in `RangeReadout`; saving clears it and the saved range appears in `spans` after the app reloads its list.
- The copied command added to Claude Code lists the app's tools, and a request without the token gets 401.

Read [the screen's other parts](references/screen-parts.md) when the screen must jump to a saved range, follow changes the Rust side announces, show the media header elsewhere, or format times.

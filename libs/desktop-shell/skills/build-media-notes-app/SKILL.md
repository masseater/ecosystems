---
name: build-media-notes-app
description: Use when building or changing a desktop app on @r_masseater/desktop-shell where a person opens a YouTube, niconico or SoundCloud link or a local media file, marks a time range of it, saves that range with the app's own data, and lets an AI read the saved data over the app's built-in MCP server. Covers the media-notes screen (open bar, player, timeline, range readout, saving the selected range, copying the MCP command) and the media-notes Rust crate (its state, commands, SQLite store and MCP tool results). Also use when the player stays blank, opening a link or file is refused, or a saved range does not clear.
---

# build-media-notes-app

## 前提

- <skill:@r_masseater/desktop-shell#set-up-desktop-app>
- [Screen entry](../../src/desktop-media-notes.ts)
- [Protocol](../../src/media-notes/media-protocol.ts)
- [Saving a range](../../src/desktop-media-notes-save-range.ts)
- [Command results](../../src/media-notes/settled.ts)
- [Range atoms](../../src/select-range/range.ts)
- [Media stage](../../src/media-stage/media-stage.tsx)
- [Players](../../src/play-media/mount.ts)
- [Crate entry](../../native/media-notes/src/lib.rs)
- [App state](../../native/media-notes/src/media_notes.rs)
- [Open commands](../../native/media-notes/src/open_media/mod.rs)
- [Store](../../native/media-notes/src/db/store.rs)
- [MCP results](../../native/media-notes/src/mcp.rs)
- [MCP server](../../native/desktop-shell/src/serve_tools/mod.rs)

A media-notes app is a desktop-shell app with two more parts. The `media-notes` crate answers the screen's commands `open_link`, `open_file`, `choose_file` and `mcp_access` and stores the app's notes. The `@r_masseater/desktop-shell/media-notes` entry holds the screen: the opened media lives in shared atoms, the player and the timeline read them, and the app adds only what it saves about a range and how it shows the saved ranges.

## Setup

Add the screen's peers and the crate:

```sh
vp add @effect/atom-react react lucide-react niconico-embed-player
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

```tsx
import {
  CopyMcpCommand,
  MediaStage,
  OpenBar,
  RangeReadout,
  useOpened,
  useSubmit,
} from "@r_masseater/desktop-shell/media-notes";
import { Option } from "effect";
import type { ComponentProps, ReactNode } from "react";

import { saveAtom } from "./save.ts";

const NO_SPANS: ComponentProps<typeof MediaStage>["spans"] = [];

const SaveForm = (): ReactNode => {
  const { waiting, submit } = useSubmit(saveAtom);
  return (
    <form className="grid content-start gap-2" onSubmit={submit}>
      <RangeReadout />
      <button type="submit" disabled={waiting}>
        保存
      </button>
    </form>
  );
};

export const App = (): ReactNode => (
  <main className="grid gap-4 p-4 lg:grid-cols-3">
    <div className="flex gap-2 lg:col-span-3">
      <OpenBar files label="動画や曲のリンク" />
      <CopyMcpCommand name="sketchbook" />
    </div>
    {Option.match(useOpened(), {
      onNone: () => false,
      onSome: ({ media }) => (
        <>
          <MediaStage media={media} spans={NO_SPANS} hints={[]} />
          <SaveForm />
        </>
      ),
    })}
  </main>
);
```

- `OpenBar` opens a typed link, and with `files` also a chosen or dropped file; it shows the refusal of the last attempt under the field, and when two are opened at once the later one stays. Pass `files` only when the crate's `sites` include `Site::File`.
- `MediaStage` shows the title, the player, the timeline and the key hints, and takes the two keys: `M` sets the start and then the end of the range, `Space` plays and pauses. A drag on the timeline selects a range and a click seeks; an `M` press after a drag or a jump starts a new range. It spans two of three grid columns at `lg`.
- `spans` draws saved ranges on the timeline: `plain`, `warn` and `faint` in the upper lane, `guess` and `guess-warn` dashed over the media. Give each a stable `key`. `hints` adds the app's own keys to the hint line; check `ignoredKey(event)` in those key handlers so they stay quiet while a field has focus.
- `CopyMcpCommand` copies `claude mcp add --transport http <name> <url> --header "Authorization: Bearer <token>"` from `mcp_access`.

### Save the selected range

```ts
import { rangeSaveAtom, settledSave } from "@r_masseater/desktop-shell/media-notes";

import { commands } from "./bindings.ts";

export const saveAtom = rangeSaveAtom((opened, range) =>
  settledSave(() => commands.saveMark(opened.media.source, range.from, range.to)),
);
```

- `rangeSaveAtom(post)` makes the atom that saves. Writing to it reads the opened media and the selected range, runs `post`, and only after `post` succeeds clears both the range and the half-set start of an `M` press, unless the person selected another range meanwhile. A failed `post` keeps the selection so the person can save again; with nothing opened or selected it fails with `NoSuchElementError` and posts nothing.
- `settledSave(run)` runs a command function generated by tauri-specta (a promise of `{ status: "ok", data }` or `{ status: "error", error: { message } }`), decodes the `id` and `at` of the saved row, and fails with an `ApiFailed` error carrying the command's message; catch it with `Effect.catchTag("ApiFailed", …)`. Use `settledAs(decode)` for a command that answers something else and `settled` when the data needs no decoding.
- `useSubmit(saveAtom)` gives the form its submit handler and `waiting`.

## Common Mistakes

### HIGH: a save that leaves the selection set

Wrong: an atom of the app's own that posts the range from `useRange()`. The range stays selected after the save, and a range saved right after the first `M` press leaves its start set, so the next `M` ends a range from that old point. Use `rangeSaveAtom`, which clears both only after a successful post ([save-range](../../src/desktop-media-notes-save-range.ts), [range keys](../../src/select-range/use-range-key.ts)).

### HIGH: a player that never appears

Without the YouTube iframe API script the YouTube player waits for `onYouTubeIframeAPIReady` forever, and without the SoundCloud widget script the SoundCloud player fails on the missing `SC` global; both leave the stage empty with no message. Load the scripts in `index.html` ([YouTube player](../../src/play-media/youtube.ts), [SoundCloud player](../../src/play-media/soundcloud.ts)).

### HIGH: commands without their state

Registering `open_link` and the others without managing `media_notes(...)` makes each call fail because the `MediaNotes` state is missing, and leaving them out of `generate_handler!` makes `OpenBar` and `CopyMcpCommand` fail with an unknown command. Register all four and manage the state in setup ([open commands](../../native/media-notes/src/open_media/mod.rs)).

### MEDIUM: an MCP port the copied command does not name

`Setting.port` is the port written into the copied `claude mcp add` command, so serve the router on that same port. A different port leaves Claude Code with a URL where nothing answers ([app state](../../native/media-notes/src/media_notes.rs)).

### MEDIUM: per-media state in a plain atom

An app atom such as a draft note made with `Atom.make` keeps its value when another media opens. Make it with `perMedia(initial)`, which returns to `initial` whenever the opened media changes, as the range does ([range atoms](../../src/select-range/range.ts)).

## Completion

- A YouTube link opens with its title and plays; with files enabled, a dropped `.mp4` plays too.
- `M`, `M` or a drag shows the range in `RangeReadout`; saving clears it and the saved range appears in `spans` after the app reloads its list.
- The copied command added to Claude Code lists the app's tools, and a request without the token gets 401.

Read [the screen's other parts](references/screen-parts.md) when the screen must jump to a saved range, follow changes the Rust side announces, show the media header elsewhere, or format times.

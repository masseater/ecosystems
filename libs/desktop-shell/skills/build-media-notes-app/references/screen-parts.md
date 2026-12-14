# The screen's other parts

Everything here comes from `@r_masseater/desktop-shell/media-notes` unless named otherwise.

## Jump to a saved range

`useJump()` returns a function that takes a `{ from, to }`, selects it and seeks the player to `from`. Use it for the rows of a list of saved ranges:

```tsx
import { useJump } from "@r_masseater/desktop-shell/media-notes";
import type { Range } from "@r_masseater/desktop-shell/media-notes";
import type { ReactNode } from "react";

export const MarkRow = ({ range }: Readonly<{ range: Range }>): ReactNode => {
  const jump = useJump();
  return (
    <button type="button" onClick={() => jump(range)}>
      {`${range.from}–${range.to}`}
    </button>
  );
};
```

## Follow changes the Rust side announces

`useFollowing({ event, refresh })` listens to a Tauri event while the component is mounted and calls `refresh` on each one, for example when an MCP tool saved a note and the app emits `marks-changed`. The listener is replaced whenever `event` or `refresh` changes, so pass a `refresh` made with `useCallback` or taken from an atom setter.

## Read the player

- `usePlayer()` returns `Option<Player>`; a `Player` has `time()`, `seek(seconds)` and `toggle()`. It is none until the player of the opened media has loaded.
- `usePosition()` returns `{ current, duration }` in seconds, read every 200 ms, and `{ current: 0, duration: 0 }` before the player loads.
- `MediaStage` is the usual way to show them. `MediaMeta`, `MediaPlayer`, `Timeline` (with `position`, `spans` and `seek`) and `KeyHints` are its parts for a different layout; render `MediaPlayer` only once on a screen, because the player state is shared.

## Keep app state per media

`perMedia(initial)` makes a writable atom that returns to `initial` whenever another media opens. `rangeAtom` (the selected `Option<Range>`) and `anchorAtom` (the start set by the first `M`) are made with it. `openedAtom` holds the `Option<Opened>` of the opened media.

## Format and identify

- `clock(seconds)` writes `m:ss`, for example `1:05`.
- `keyOf(source)` gives `site:id`, a key for maps and React lists.
- `pageOf(source)` gives the media's page on its site, and none for a file.
- `ignoredKey(event)` is true while a modifier is held, an input method is composing, or the focus is in a field, button or editable element.
- `@r_masseater/desktop-shell/media-notes/protocol` exports the Effect schemas `SiteSchema`, `SourceSchema`, `MediaSchema`, `OpenedSchema`, `SavedSchema` and `McpAccessSchema`, which match the Rust types of the crate.

## Run effects with the shared runtime

`runtime` is the atom runtime of the screen; it provides a `KeyValueStore` backed by `localStorage`. Build the app's command atoms with `runtime.fn` so they share it, and turn the results of tauri-specta commands into effects with `settled` or `settledAs`.

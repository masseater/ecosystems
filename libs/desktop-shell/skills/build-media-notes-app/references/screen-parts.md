# The screen's other parts

Everything here comes from `@r_masseater/desktop-shell/media-notes` unless named otherwise.

## Jump to a saved range

Send `JumpedTo({ range })` of `mediaNotesMessage()` to `MediaNotes`: it selects the range and seeks the player to its start. Use it for the rows of a list of saved ranges:

```ts
import { MediaNotes, mediaNotesMessage, rangeSchema } from "@r_masseater/desktop-shell/media-notes";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const MediaNotesMessage = mediaNotesMessage();

const MarkRowMessage = UiSchema.TaggedEnum({ PressedRow: {} });

export const MarkRow = Html.component({
  name: "MarkRow",
  props: Schema.Struct({ range: rangeSchema() }),
  model: Schema.Struct({}),
  message: MarkRowMessage,
}).make({
  init: () => ({}),
  update: (step) => step.send(MediaNotes, MediaNotesMessage.JumpedTo({ range: step.props.range })),
  view: (html) =>
    html.button
      .attr("type", "button")
      .on("click", MarkRowMessage.PressedRow())
      .children(`${html.props.range.from}–${html.props.range.to}`),
});
```

`SoughtTo({ at })` seeks without touching the range, and `SelectedRange({ range })` selects without seeking.

## Follow changes the Rust side announces

`following(event, message)` is a subscription that sends `message` to its component on each Tauri `event`, for example when an MCP tool saved a note and the app emits `marks-changed`. Put it in the component's `subscriptions` and reload the list on that message.

## Read the player

`MediaStage` owns the player, and the player exists only inside it, so render it once on a screen. Its position stays inside the stage; an app that needs the time of the play head reads the range or the seek of `MediaNotes` instead. `MediaMeta(html, { media, duration })` draws the title, the site, the artist, the length and the link to the page for a different place on the screen.

## Keep app state per media

`h.reads.notes.opened` is the `Option` of the opened media and `h.reads.notes.range` the `Option` of the selected range. A component rendered with `key: keyOf(media.source)` returns to `init` whenever another media opens.

## Identify media and keys

- `keyOf(source)` gives `site:id`, a key for maps and keyed components.
- `pageOf(source)` gives the media's page on its site, and none for a file.
- `HtmlSubscription.shortcuts` from `effect/ui/html` skips presses typed into a field, as the stage's own keys do.

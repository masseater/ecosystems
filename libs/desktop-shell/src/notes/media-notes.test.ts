import { describe, expect, it } from "@effect/vitest";
import { Effect, Number as Num, Option } from "effect";
import { Story } from "effect/ui/testing";

import type { Opened } from "#/media-notes/media-protocol.ts";

import { MediaNotes, MediaNotesMessage } from "./media-notes.ts";

const media = (id: string): Opened => ({
  media: { source: { site: "file", id }, title: id, artist: "" },
  location: id,
});

const opened = Effect.fn(function* opened() {
  const story = yield* Story.make(MediaNotes, {});
  return story.send(MediaNotesMessage.OpenedMedia({ opened: media("song") }));
});

describe("MediaNotes", () => {
  it.effect("clears the range and the half-set start once the same range is saved", () =>
    Effect.gen(function* saving() {
      const story = yield* opened();
      story.send(MediaNotesMessage.MarkedAt({ at: 30 }));

      expect(story.model.range).toStrictEqual(Option.some({ from: 30, to: 30 }));

      story.send(MediaNotesMessage.SavedRange({ range: { from: 30, to: 30 } }));

      expect(story.model).toMatchObject({ range: Option.none(), anchor: Option.none() });
    }),
  );

  it.effect("keeps a range selected after the saved one", () =>
    Effect.gen(function* reselecting() {
      const story = yield* opened();
      story
        .send(MediaNotesMessage.SelectedRange({ range: { from: 1, to: 2 } }))
        .send(MediaNotesMessage.SelectedRange({ range: { from: 5, to: 9 } }))
        .send(MediaNotesMessage.SavedRange({ range: { from: 1, to: 2 } }));

      expect(story.model.range).toStrictEqual(Option.some({ from: 5, to: 9 }));
    }),
  );

  it.effect("selects a jumped range and seeks to its start", () =>
    Effect.gen(function* jumping() {
      const story = yield* opened();
      const before = story.model.seek.count;
      story.send(MediaNotesMessage.JumpedTo({ range: { from: 12, to: 18 } }));

      expect(story.model.range).toStrictEqual(Option.some({ from: 12, to: 18 }));
      expect(story.model.seek).toStrictEqual({ to: 12, count: Num.increment(before) });
    }),
  );

  it.effect("forgets the range when another media opens", () =>
    Effect.gen(function* reopening() {
      const story = yield* opened();
      story
        .send(MediaNotesMessage.MarkedAt({ at: 4 }))
        .send(MediaNotesMessage.OpenedMedia({ opened: media("other") }));

      expect(story.model).toMatchObject({ range: Option.none(), anchor: Option.none() });
    }),
  );
});

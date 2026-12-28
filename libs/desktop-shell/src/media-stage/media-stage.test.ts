import { describe, expect, it } from "@effect/vitest";
import { Effect, Number as Num, Option } from "effect";
import { Story } from "effect/ui/testing";

import type { Opened } from "#/media-notes/media-protocol.ts";
import { MediaNotes, MediaNotesMessage } from "#/notes/media-notes.ts";

import { MediaStage } from "./media-stage.ts";

/** @hime5 desktop-shell.test.media-stage.opened */
const OPENED: Opened = {
  media: { source: { site: "file", id: "song" }, title: "song", artist: "" },
  location: "song",
};

/** @hime5 desktop-shell.test.media-stage.shared */
const SHARED = { opened: Option.some(OPENED), range: Option.none(), seek: { to: 0, count: 0 } };

const playing = Effect.fn(function* playing() {
  const story = yield* Story.make(MediaStage, { spans: [], hints: [] });
  return story
    .shared(MediaNotes, SHARED)
    .send({ _tag: "TickedPlayer", position: { current: 0, duration: 100 } });
});

describe("MediaStage", () => {
  it.effect("selects the dragged span of the timeline", () =>
    Effect.gen(function* dragging() {
      const story = yield* playing();
      story
        .send({ _tag: "StartedPull", fraction: 0.1 })
        .send({ _tag: "MovedPull", fraction: 0.3 })
        .sent(MediaNotes, MediaNotesMessage.SelectedRange({ range: { from: 10, to: 30 } }))
        .send({ _tag: "EndedPull", fraction: 0.3 });

      expect(story.model.press).toStrictEqual(Option.none());
    }),
  );

  it.effect("seeks where the timeline is clicked", () =>
    Effect.gen(function* clicking() {
      const story = yield* playing();
      story
        .send({ _tag: "StartedPull", fraction: 0.5 })
        .send({ _tag: "MovedPull", fraction: 0.501 })
        .send({ _tag: "EndedPull", fraction: 0.501 })
        .sent(MediaNotes, MediaNotesMessage.SoughtTo({ at: 50.1 }));
    }),
  );

  it.effect("tells the marked position of the player", () =>
    Effect.gen(function* marking() {
      const story = yield* playing();
      const before = story.model.marks;
      story.send({ _tag: "PressedMark" });

      expect(story.model.marks).toBe(Num.increment(before));

      story
        .send({ _tag: "MarkedPlayer", at: 42 })
        .sent(MediaNotes, MediaNotesMessage.MarkedAt({ at: 42 }));
    }),
  );
});

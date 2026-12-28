import { Number as Num, Option, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";

import { OpenedSchema } from "#/media-notes/media-protocol.ts";
import type { Opened } from "#/media-notes/media-protocol.ts";
import { RangeSchema, marked } from "#/select-range/range.ts";
import type { Range } from "#/select-range/range.ts";

/** @hime5 desktop-shell.media-notes.seek-schema */
const SeekSchema = Schema.Struct({ to: Schema.Finite, count: Schema.Int });

/**
 * @hime5 desktop-shell.media-notes.seek
 * @stability experimental
 */
export type Seek = typeof SeekSchema.Type;

/**
 * The messages that the parts and the app send to `MediaNotes`.
 *
 * @stability experimental
 */
export const MediaNotesMessage = UiSchema.TaggedEnum({
  OpenedMedia: { opened: OpenedSchema },
  SelectedRange: { range: RangeSchema },
  MarkedAt: { at: Schema.Finite },
  JumpedTo: { range: RangeSchema },
  SoughtTo: { at: Schema.Finite },
  SavedRange: { range: RangeSchema },
});

/** @hime5 desktop-shell.media-notes.model */
const ModelSchema = Schema.Struct({
  opened: Schema.Option(OpenedSchema),
  range: Schema.Option(RangeSchema),
  anchor: Schema.Option(Schema.Finite),
  seek: SeekSchema,
});

type Model = typeof ModelSchema.Type;

/**
 * What `MediaNotes` shares with the parts and the app.
 *
 * @hime5 desktop-shell.media-notes.shared
 * @stability experimental
 */
export type MediaNotesState = Readonly<{
  opened: Option.Option<Opened>;
  range: Option.Option<Range>;
  seek: Seek;
}>;

/** @hime5 desktop-shell.media-notes.start */
const START = 0;

/** @hime5 desktop-shell.media-notes.empty */
const EMPTY: Model = {
  opened: Option.none(),
  range: Option.none(),
  anchor: Option.none(),
  seek: { to: START, count: START },
};

const sought = (model: Model, to: number): Seek => ({ to, count: Num.increment(model.seek.count) });

const sameRange = (one: Option.Option<Range>, other: Range): boolean =>
  Option.exists(one, ({ from, to }) => from === other.from && to === other.to);

const shared = ({ opened, range, seek }: Model): MediaNotesState => ({ opened, range, seek });

/**
 * Holds the opened media and the selected range of a media-notes screen.
 * Host it on the screen's root with `Component.provide`.
 *
 * @stability experimental
 */
export const MediaNotes = Component.define({
  name: "MediaNotes",
  model: ModelSchema,
  message: MediaNotesMessage,
  shares: {
    value: ({ model }) => shared(model),
    receives: ["OpenedMedia", "SelectedRange", "MarkedAt", "JumpedTo", "SoughtTo", "SavedRange"],
  },
}).make({
  init: () => EMPTY,
  update: {
    OpenedMedia: (step, { opened }) =>
      step.evolve({ ...EMPTY, opened: Option.some(opened), seek: sought(step.model, START) }),
    SelectedRange: (step, { range }) => step.evolve({ range: Option.some(range) }),
    MarkedAt: (step, { at }) => step.evolve(marked(step.model, at)),
    JumpedTo: (step, { range }) =>
      step.evolve({ range: Option.some(range), seek: sought(step.model, range.from) }),
    SoughtTo: (step, { at }) => step.evolve({ seek: sought(step.model, at) }),
    SavedRange: (step, { range }) => {
      if (sameRange(step.model.range, range)) {
        return step.evolve({ range: Option.none(), anchor: Option.none() });
      }
      return step.model;
    },
  },
});

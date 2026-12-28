import { Match, Number as Num, Option, Schema, pipe } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";

import { MediaMeta } from "#/media/media-meta.ts";
import { MediaNotes, MediaNotesMessage } from "#/notes/media-notes.ts";
import { HintSchema, KeyHints } from "#/play-media/key-hints.ts";
import { PlayMedia } from "#/play-media/play-media.ts";
import type { Report } from "#/play-media/play-media.ts";
import { PositionSchema, STILL } from "#/player.ts";
import { SpanSchema, spanOf } from "#/select-range/range.ts";
import { Timeline } from "#/select-range/timeline.ts";
import type { Pull } from "#/select-range/timeline.ts";

/** @hime5 desktop-shell.media-stage.drag-fraction */
const DRAG = 0.005;

/** @hime5 desktop-shell.media-stage.press-schema */
const PressSchema = Schema.Struct({ at: Schema.Finite, dragged: Schema.Boolean });

/** @hime5 desktop-shell.media-stage.message */
const MediaStageMessage = UiSchema.TaggedEnum({
  TickedPlayer: { position: PositionSchema },
  MarkedPlayer: { at: Schema.Finite },
  PressedMark: {},
  PressedPlay: {},
  StartedPull: { fraction: Schema.Finite },
  MovedPull: { fraction: Schema.Finite },
  EndedPull: { fraction: Schema.Finite },
  CancelledPull: {},
});

type Message = typeof MediaStageMessage.Type;

const reported = (report: Report): Message =>
  Match.valueTags(report, {
    Marked: ({ at }) => MediaStageMessage.MarkedPlayer({ at }),
    Ticked: ({ position }) => MediaStageMessage.TickedPlayer({ position }),
  });

const pulled = ({ x: fraction, phase }: Pull): Message =>
  Match.value(phase).pipe(
    Match.when("start", () => MediaStageMessage.StartedPull({ fraction })),
    Match.when("move", () => MediaStageMessage.MovedPull({ fraction })),
    Match.when("end", () => MediaStageMessage.EndedPull({ fraction })),
    Match.orElse(() => MediaStageMessage.CancelledPull()),
  );

/**
 * The title, player, timeline and key hints of the opened media. `M` sets the
 * start and then the end of the range, `Space` plays and pauses, a drag on the
 * timeline selects a range and a click seeks. `spans` draws saved ranges on
 * the timeline and `hints` adds the app's own keys to the hint line.
 *
 * @stability experimental
 */
export const MediaStage = Html.component({
  name: "MediaStage",
  props: Schema.Struct({ spans: Schema.Array(SpanSchema), hints: Schema.Array(HintSchema) }),
  model: Schema.Struct({
    position: PositionSchema,
    toggles: Schema.Int,
    marks: Schema.Int,
    press: Schema.Option(PressSchema),
  }),
  message: MediaStageMessage,
  reads: { notes: MediaNotes },
}).make({
  init: () => ({ position: STILL, toggles: 0, marks: 0, press: Option.none() }),
  update: {
    TickedPlayer: (step, { position }) => step.evolve({ position }),
    MarkedPlayer: (step, { at }) => step.send(MediaNotes, MediaNotesMessage.MarkedAt({ at })),
    PressedMark: (step) => step.evolve({ marks: Num.increment }),
    PressedPlay: (step) => step.evolve({ toggles: Num.increment }),
    StartedPull: (step, { fraction }) =>
      step.evolve({ press: Option.some({ at: fraction, dragged: false }) }),
    CancelledPull: (step) => step.evolve({ press: Option.none() }),
    MovedPull: (step, { fraction }) =>
      step.model.press.pipe(
        Option.filter(({ at, dragged }) => dragged || Math.abs(fraction - at) >= DRAG),
        Option.match({
          onNone: () => step.model,
          onSome: ({ at }) =>
            step.evolve({ press: Option.some({ at, dragged: true }) }).send(
              MediaNotes,
              MediaNotesMessage.SelectedRange({
                range: spanOf([
                  at * step.model.position.duration,
                  fraction * step.model.position.duration,
                ]),
              }),
            ),
        }),
      ),
    EndedPull: (step, { fraction }) => {
      const released = step.evolve({ press: Option.none() });
      if (Option.exists(step.model.press, ({ dragged }) => dragged)) {
        return released;
      }
      return released.send(
        MediaNotes,
        MediaNotesMessage.SoughtTo({ at: fraction * step.model.position.duration }),
      );
    },
  },
  view: (html, model) =>
    Option.match(html.reads.notes.opened, {
      onNone: () => html.section.class("dsh-media-stage"),
      onSome: (opened) => {
        const player = pipe(
          PlayMedia({
            opened,
            seek: html.reads.notes.seek,
            toggles: model.toggles,
            marks: model.marks,
          }),
          Mount.map((report) => reported(report)),
        );
        return html.section.class("dsh-media-stage").children(
          MediaMeta(html, { media: opened.media, duration: model.position.duration }),
          html.div.class("dsh-player").key(opened.location).onMount(player),
          Timeline(html, {
            position: model.position,
            spans: html.props.spans,
            range: html.reads.notes.range,
            pulled,
          }),
          KeyHints(html, html.props.hints),
        );
      },
    }),
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      { key: "m", message: MediaStageMessage.PressedMark() },
      { key: "M", message: MediaStageMessage.PressedMark() },
      { key: " ", message: MediaStageMessage.PressedPlay() },
    ]),
  ],
});

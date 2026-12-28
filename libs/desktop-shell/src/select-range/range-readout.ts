import { preciseClock } from "@r_masseater/quinvaro";
import { Option, Schema } from "effect";
import { Html } from "effect/ui/html";

import { MediaNotes } from "#/notes/media-notes.ts";

/** @hime5 desktop-shell.range-readout.digits */
const DIGITS = 1;

/** @hime5 desktop-shell.range-readout.empty */
const EMPTY = "–";

/**
 * The start, end and length of the selected range.
 *
 * @stability experimental
 */
export const RangeReadout = Html.component({
  name: "RangeReadout",
  model: Schema.Struct({}),
  message: Schema.Never,
  reads: { notes: MediaNotes },
}).make({
  init: () => ({}),
  update: (step) => step.model,
  view: (html) =>
    Option.match(html.reads.notes.range, {
      onNone: () => html.p.class("dsh-range-readout").attr("data-empty", "").children(EMPTY),
      onSome: ({ from, to }) =>
        html.p
          .class("dsh-range-readout")
          .children(
            html.span.children(`${preciseClock(from)}–${preciseClock(to)}`),
            html.span.class("dsh-quiet").children(`${(to - from).toFixed(DIGITS)} 秒`),
          ),
    }),
});

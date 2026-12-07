import { Array as Arr, Effect, Schema, pipe } from "effect";

import { readSong } from "#/read-song/index.ts";
import type { SourceIssue } from "#/read-song/index.ts";
import { compareWithSong } from "#/timeline/index.ts";
import type { Comparison, Written } from "#/timeline/index.ts";

/** Alias of the Schema tagged error constructor, so the error class extends a local name. */
const taggedError = Schema.TaggedError;

export class InvalidOutput extends taggedError<InvalidOutput, { readonly brand: unique symbol }>()(
  "InvalidOutput",
  { message: Schema.String, text: Schema.String },
  { identifier: "InvalidOutput" },
) {}

/** Changes a conversion had to make, counted as events moved onto the grid. */
export interface Adjustments {
  readonly offGrid: number;
}

/**
 * Result of a conversion: the fumx text, how it compares with the source, and the adjustments made.
 */
export interface Converted {
  readonly text: string;
  readonly comparison: Comparison;
  readonly adjustments: Adjustments;
}

/** Written fumx output with the count of events that had to be moved onto the grid. */
export interface Checked extends Written {
  readonly offGrid: number;
}

/** Formats a read issue as "line:column message". */
const issueText = (issue: SourceIssue): string =>
  `${String(issue.line)}:${String(issue.column)} ${issue.message}`;

/**
 * Reads written fumx text back and compares it with what was written, failing when the text does
 * not read.
 */
export const roundTrip = Effect.fn("roundTrip")(function* check(path: string, fumx: Checked) {
  const read = yield* readSong({ path, read: () => Effect.succeed(fumx.text) }).pipe(
    Effect.withSpan("readSong"),
  );
  if (read.status === "invalid") {
    return yield* InvalidOutput.make({
      message: pipe(read.issues, Arr.map(issueText), Arr.join("\n")),
      text: fumx.text,
    });
  }
  const comparison = compareWithSong({ plan: fumx.plan, bars: fumx.bars, song: read.song });
  yield* Effect.annotateCurrentSpan({
    matches: comparison.matches,
    notes: comparison.notes.expected,
  });
  const converted: Converted = {
    text: fumx.text,
    comparison,
    adjustments: { offGrid: fumx.offGrid },
  };
  return converted;
});

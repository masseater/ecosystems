import { Array as Arr, Schema, String as Str, pipe } from "effect";
import type { Effect } from "effect";

import type { Issue } from "./format.ts";

const taggedError = Schema.TaggedError;

class Unreadable extends taggedError<Unreadable, { readonly brand: unique symbol }>()(
  "Unreadable",
  { path: Schema.String, message: Schema.String },
) {}

/** @hime5 content-modules.unreadable.start */
const START = 0;

/** @hime5 content-modules.unreadable.first-column */
const FIRST_COLUMN = 1;

/** @hime5 content-modules.unreadable.source */
type Source = Readonly<{ path: string; content: string }>;

const placeOf = ({ path, content }: Source, start: number): string => {
  const lines = pipe(content, Str.slice(START, start), Str.split("\n"));
  const column = Arr.lastNonEmpty(lines).length + FIRST_COLUMN;
  return `${path}:${lines.length.toString()}:${column.toString()}`;
};

/** @internal */
export const reported = (
  source: Source,
  issues: readonly Issue[],
): Effect.Effect<never, Unreadable> => {
  const lines = pipe(
    issues,
    Arr.map(({ start, message }) => `${placeOf(source, start)} ${message}`),
  );
  return Unreadable.make({ path: source.path, message: Arr.join(lines, "\n") });
};

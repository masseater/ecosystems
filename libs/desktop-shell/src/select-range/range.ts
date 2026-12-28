import { Option, Schema, pipe } from "effect";

/** @hime5 desktop-shell.range.range-schema */
export const RangeSchema = Schema.Struct({ from: Schema.Finite, to: Schema.Finite }).annotate({
  identifier: "Range",
});

/** @hime5 desktop-shell.range.range */
export type Range = typeof RangeSchema.Type;

/** @hime5 desktop-shell.range.tone-schema */
export const ToneSchema = Schema.Literals(["plain", "warn", "faint", "guess", "guess-warn"]);

/** @hime5 desktop-shell.range.tone */
export type Tone = typeof ToneSchema.Type;

/** @hime5 desktop-shell.range.span-schema */
export const SpanSchema = Schema.Struct({
  key: Schema.String,
  from: Schema.Finite,
  to: Schema.Finite,
  tone: ToneSchema,
}).annotate({ identifier: "Span" });

/** @hime5 desktop-shell.range.span */
export type Span = typeof SpanSchema.Type;

/**
 * @hime5 desktop-shell.range.selection
 * @internal
 */
export type Selection = Readonly<{
  anchor: Option.Option<number>;
  range: Option.Option<Range>;
}>;

export const spanOf = ([one, other]: readonly [number, number]): Range => ({
  from: Math.min(one, other),
  to: Math.max(one, other),
});

const openStart = ({ anchor, range }: Selection): Option.Option<number> =>
  pipe(
    anchor,
    Option.filter((start) =>
      Option.exists(range, ({ from, to }) => from === start && to === start),
    ),
  );

/** @internal */
export const marked = (selection: Selection, now: number): Selection =>
  Option.match(openStart(selection), {
    onNone: () => ({ anchor: Option.some(now), range: Option.some({ from: now, to: now }) }),
    onSome: (start) => ({ anchor: Option.none(), range: Option.some(spanOf([start, now])) }),
  });

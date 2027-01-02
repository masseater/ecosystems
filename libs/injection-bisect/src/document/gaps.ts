import { Array as Arr, Option, Order, String as Str, pipe } from "effect";

import type { Span } from "./parser.ts";
import type { Region } from "./region.ts";

/** @hime5 injection-bisect.gaps.start */
const START = 0;

/** @hime5 injection-bisect.gaps.piece */
const PIECE = /[^<>"=\n{}[\]]+/gu;

/** @hime5 injection-bisect.gaps.wordy */
const WORDY = /(?:[\p{L}\p{M}'’]+[\s,:]+){3,}[\p{L}\p{M}'’]+|[^\P{L}A-Za-z]{6,}/u;

/** @hime5 injection-bisect.gaps.joint */
const JOINT = "\n";

/** @hime5 injection-bisect.gaps.gathered */
export interface Gathered {
  readonly text: string;
  readonly spans: readonly Span[];
}

const byStart = Order.mapInput(Order.Number, ({ start }: Span) => start);

const between = (text: string, spans: readonly Span[]): readonly Span[] => {
  const gaps: Span[] = [];
  let from = START;
  for (const { start, end } of Arr.sort(spans, byStart)) {
    if (start > from) {
      gaps.push({ start: from, end: start });
    }
    from = Math.max(from, end);
  }
  return [...gaps, { start: from, end: text.length }];
};

const piecesIn =
  (text: string) =>
  (gap: Span): readonly (readonly [string, Span])[] =>
    pipe(
      [...pipe(text, Str.slice(gap.start, gap.end), Str.matchAll(PIECE))],
      Arr.map((match) => {
        const [piece] = match;
        const start = gap.start + (match.index ?? START);
        return [piece, { start, end: start + piece.length }] as const;
      }),
    );

const wordyIn =
  (text: string) =>
  (gap: Span): readonly Span[] =>
    pipe(
      piecesIn(text)(gap),
      Arr.filter(([piece]) => WORDY.test(piece)),
      Arr.map(([, span]) => span),
    );

export const wordyGapsIn =
  (text: string) =>
  (spans: readonly Span[]): readonly Span[] =>
    pipe(between(text, spans), Arr.flatMap(wordyIn(text)));

export const leftoverGapsIn =
  (text: string) =>
  (spans: readonly Span[]): readonly Span[] =>
    pipe(
      between(text, spans),
      Arr.flatMap(piecesIn(text)),
      Arr.filter(([piece]) => Str.trim(piece) !== "" && !WORDY.test(piece)),
      Arr.map(([, span]) => span),
    );

export const gathered = (text: string, spans: readonly Span[]): Gathered => {
  const [, places] = Arr.mapAccum(spans, START, (from, { start, end }) => {
    const to = from + end - start;
    return [to + JOINT.length, { start: from, end: to }] as const;
  });
  return {
    text: pipe(
      spans,
      Arr.map(({ start, end }) => Str.slice(start, end)(text)),
      Arr.join(JOINT),
    ),
    spans: places,
  };
};

/** @hime5 injection-bisect.gaps.shift */
interface Shift {
  readonly end: number;
  readonly by: number;
}

const shiftsOf = (spans: readonly Span[], places: readonly Span[]): readonly Shift[] =>
  Arr.zipWith(spans, places, (span, place) => ({ end: place.end, by: span.start - place.start }));

const shiftAt = (shifts: readonly Shift[], at: number): number =>
  pipe(
    Arr.findFirst(shifts, ({ end }) => at <= end),
    Option.match({ onNone: () => at, onSome: ({ by }) => at + by }),
  );

export const placedIn = (
  spans: readonly Span[],
  places: readonly Span[],
): ((span: Span) => Span) => {
  const shifts = shiftsOf(spans, places);
  return ({ start, end }) => ({ start: shiftAt(shifts, start), end: shiftAt(shifts, end) });
};

export const splitOver =
  (spans: readonly Span[], places: readonly Span[]) =>
  (region: Region): readonly Region[] =>
    pipe(
      Arr.zip(spans, places),
      Arr.filter(([, { start, end }]) => start < region.end && region.start < end),
      Arr.map(([{ start, end }]) => ({ start, end, probability: region.probability })),
    );

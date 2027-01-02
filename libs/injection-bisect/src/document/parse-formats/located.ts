import { Option, Array as Arr, Order, String as Str, pipe } from "effect";

import type { Span, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.located.start */
const START = 0;

/** @hime5 injection-bisect.located.whole-match */
const WHOLE_MATCH = 0;

/** @hime5 injection-bisect.located.step */
const STEP = 1;

/** @hime5 injection-bisect.located.search-midpoint */
const SEARCH_MIDPOINT = 0.5;

/** @hime5 injection-bisect.located.line-break */
const LINE_BREAK = /\r\n|\r|\n/gu;

/** @hime5 injection-bisect.located.taken */
const TAKEN = 1;

/** @hime5 injection-bisect.located.fold */
const FOLD = /(?:\r\n|\r|\n)[ \t]/gu;

/** @hime5 injection-bisect.located.nothing */
const NOTHING = /(?!)/gu;

/** @hime5 injection-bisect.located.located */
interface Located {
  readonly text: string;
  readonly folded?: boolean;
  readonly lineEndings?: boolean;
  readonly ranges?: readonly Span[];
}

/** @hime5 injection-bisect.located.view */
interface View {
  readonly text: string;
  readonly offsets: readonly number[];
}

const foldsIn = (folded: boolean): RegExp => {
  if (folded) {
    return FOLD;
  }
  return NOTHING;
};

const removedPositions = (matches: Iterable<RegExpMatchArray>): readonly number[] =>
  Array.from(matches, (match) => {
    const [found] = match;
    const index = match.index ?? START;
    return Array.from({ length: found.length }, (_unit, at) => index + at);
  }).flat();

const viewOf = ({ text, folded = false, lineEndings = false }: Located): View => {
  const matches = Str.matchAll(foldsIn(folded))(text);
  const removed = new Set(removedPositions(matches));
  const offsets = pipe(
    Array.from({ length: text.length }, (_unit, at) => at),
    Arr.filter((at) => !removed.has(at)),
    Arr.filter((at) => !(lineEndings && text[at] === "\r" && text[at + STEP] === "\n")),
  );
  return {
    text: pipe(
      offsets,
      Arr.map((at) => {
        const letter = text[at] ?? "";
        if (lineEndings && letter === "\r") {
          return "\n";
        }
        return letter;
      }),
      Arr.join(""),
    ),
    offsets: [...offsets, text.length],
  };
};

const longestFirst = Order.flip(Order.mapInput(Order.Number, (value: string) => value.length));

const spanOfView = (view: View, start: number, end: number): Option.Option<Span> =>
  Option.all([
    Option.fromNullishOr(view.offsets[start]),
    Option.fromNullishOr(view.offsets[end - STEP]),
  ]).pipe(Option.map(([from, last]) => ({ start: from, end: last + STEP })));

const occurrenceIn =
  (text: string) =>
  (value: string, from: number): Option.Option<number> =>
    Str.indexOf(value, from)(text);

const upperBound = (starts: readonly number[], target: number): number => {
  const search = (low: number, high: number): number => {
    if (low >= high) {
      return low;
    }
    const middle = Math.floor(low + (high - low) * SEARCH_MIDPOINT);
    if ((starts[middle] ?? START) > target) {
      return search(low, middle);
    }
    return search(middle + STEP, high);
  };
  return search(START, starts.length);
};

const allowedSpanOf = (ranges: Option.Option<readonly Span[]>): ((span: Span) => boolean) =>
  Option.match(ranges, {
    onNone: () => () => true,
    onSome: (allowed) => {
      const sorted = Arr.sort(
        allowed,
        Order.mapInput(Order.Number, (range: Span) => range.start),
      );
      const starts = pipe(
        sorted,
        Arr.map((range) => range.start),
      );
      const [, maxEnds] = Arr.mapAccum(sorted, START, (maxEnd, range) => {
        const next = Math.max(maxEnd, range.end);
        return [next, next] as const;
      });
      return (span: Span): boolean => {
        const count = upperBound(starts, span.start);
        if (count === START) {
          return false;
        }
        return (maxEnds[count - STEP] ?? START) >= span.end;
      };
    },
  });

const isFreeIn = (taken: Uint8Array, start: number, end: number): boolean =>
  !taken.subarray(start, end).includes(TAKEN);

const occurrenceSpan = (
  check: Readonly<{
    view: View;
    taken: Uint8Array;
    allowedSpan: (span: Span) => boolean;
  }>,
  request: Readonly<{ value: string; allowedOnly: boolean }>,
  start: number,
): Option.Option<Span> => {
  const end = start + request.value.length;
  const span = spanOfView(check.view, start, end);
  const allowed = !request.allowedOnly || Option.exists(span, check.allowedSpan);
  if (isFreeIn(check.taken, start, end) && allowed && Option.isSome(span)) {
    return span;
  }
  return Option.none();
};

const locatorOf = (
  view: View,
  ranges: Option.Option<readonly Span[]>,
): ((value: string) => Option.Option<Span>) => {
  const cursors = new Map<string, number>();
  const taken = new Uint8Array(view.text.length);
  const occurrenceFrom = occurrenceIn(view.text);
  const check = { view, taken, allowedSpan: allowedSpanOf(ranges) };
  const take = (value: string, start: number, end: number): void => {
    cursors.set(value, Math.max(cursors.get(value) ?? START, end));
    taken.fill(TAKEN, start, end);
  };
  const freeSpanOf = (value: string, from: number, allowedOnly: boolean): Option.Option<Span> => {
    let found = occurrenceFrom(value, from);
    while (Option.isSome(found)) {
      const start = found.value;
      const span = occurrenceSpan(check, { value, allowedOnly }, start);
      if (Option.isSome(span)) {
        take(value, start, start + value.length);
        return span;
      }
      cursors.set(value, Math.max(cursors.get(value) ?? START, start + STEP));
      found = occurrenceFrom(value, start + STEP);
    }
    return Option.none();
  };
  return (value) => {
    if (value === "") {
      return Option.none();
    }
    const from = cursors.get(value) ?? START;
    return Option.match(ranges, {
      onNone: () => freeSpanOf(value, from, false),
      onSome: () => {
        const inside = freeSpanOf(value, from, true);
        if (Option.isSome(inside)) {
          return inside;
        }
        return freeSpanOf(value, START, false);
      },
    });
  };
};

export const proseUnitsOf =
  (located: Located) =>
  (values: readonly string[]): readonly Unit[] => {
    const locate = locatorOf(viewOf(located), Option.fromNullishOr(located.ranges));
    return pipe(
      Arr.sort(values, longestFirst),
      Arr.flatMap((value) => Option.toArray(locate(value))),
      Arr.filter(({ start, end }) =>
        PROSE.test(pipe(located.text, Str.slice(start, end), Str.trim)),
      ),
      Arr.map(({ start, end }) => ({ kind: "prose", start, end })),
    );
  };

export const lineSpansOf = (text: string): readonly (readonly [string, Span])[] => {
  const breaks = Array.from(Str.matchAll(LINE_BREAK)(text), (match) => ({
    at: match.index ?? START,
    length: match[WHOLE_MATCH].length,
  }));
  const [from, lines] = Arr.mapAccum(
    breaks,
    START,
    (start, { at, length }) =>
      [at + length, [Str.slice(start, at)(text), { start, end: at }] as const] as const,
  );
  return [...lines, [Str.slice(from)(text), { start: from, end: text.length }] as const];
};

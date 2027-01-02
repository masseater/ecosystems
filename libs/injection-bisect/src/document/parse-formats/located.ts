import { Option, Array as Arr, Order, String as Str, pipe } from "effect";

import type { Span, Unit } from "#/document/parser.ts";

import { PROSE } from "./prose.ts";

/** @hime5 injection-bisect.located.start */
const START = 0;

/** @hime5 injection-bisect.located.step */
const STEP = 1;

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

const locatorOf = (view: View): ((value: string) => Option.Option<Span>) => {
  const cursors = new Map<string, number>();
  const taken = new Uint8Array(view.text.length);
  const isFree = (start: number, end: number): boolean =>
    !taken.subarray(start, end).includes(TAKEN);
  const occurrenceFrom = (value: string, from: number): Option.Option<number> =>
    pipe(
      Str.slice(from)(view.text),
      Str.indexOf(value),
      Option.map((at) => at + from),
    );
  const freeIndexOf = (value: string): Option.Option<number> => {
    let found = occurrenceFrom(value, cursors.get(value) ?? START);
    while (Option.isSome(found) && !isFree(found.value, found.value + value.length)) {
      found = occurrenceFrom(value, found.value + STEP);
    }
    return found;
  };
  return (value) => {
    const found = freeIndexOf(value);
    if (value === "" || Option.isNone(found)) {
      return Option.none();
    }
    const start = found.value;
    const end = start + value.length;
    cursors.set(value, end);
    taken.fill(TAKEN, start, end);
    return Option.all([
      Option.fromNullishOr(view.offsets[start]),
      Option.fromNullishOr(view.offsets[end - STEP]),
    ]).pipe(Option.map(([from, last]) => ({ start: from, end: last + STEP })));
  };
};

export const proseUnitsOf =
  (located: Located) =>
  (values: readonly string[]): readonly Unit[] => {
    const locate = locatorOf(viewOf(located));
    return pipe(
      Arr.sort(values, longestFirst),
      Arr.flatMap((value) => Option.toArray(locate(value))),
      Arr.filter(({ start, end }) =>
        PROSE.test(pipe(located.text, Str.slice(start, end), Str.trim)),
      ),
      Arr.map(({ start, end }) => ({ kind: "prose", start, end })),
    );
  };

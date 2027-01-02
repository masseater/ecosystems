import { Predicate, Result, Array as Arr, Option, String as Str, pipe } from "effect";
import ICAL from "ical.js";

import type { Parser, Span, Unit } from "#/document/parser.ts";

import { lineSpansOf, proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.calendar.start */
const START = 0;

/** @hime5 injection-bisect.calendar.step */
const STEP = 1;

/** @hime5 injection-bisect.calendar.colon */
const COLON = ":";

/** @hime5 injection-bisect.calendar.quote */
const QUOTE = '"';

/** @hime5 injection-bisect.calendar.space */
const SPACE = " ";

/** @hime5 injection-bisect.calendar.tab */
const TAB = "\t";

/** @hime5 injection-bisect.calendar.begin-key */
const BEGIN_KEY = "begin";

/** @hime5 injection-bisect.calendar.end-key */
const END_KEY = "end";

type Component = InstanceType<typeof ICAL.Component>;

const escaped = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("\\", String.raw`\\`),
    Str.replaceAll(";", String.raw`\;`),
    Str.replaceAll(",", String.raw`\,`),
    Str.replaceAll("\n", String.raw`\n`),
  );

const textsIn = (component: Component): readonly string[] => [
  ...pipe(
    component.getAllProperties(),
    Arr.filter(({ type }) => type === "text"),
    Arr.flatMap((property): readonly unknown[] => property.getValues().flat()),
    Arr.filter((value) => Predicate.isString(value)),
  ),
  ...pipe(
    component.getAllSubcomponents(),
    Arr.flatMap((child) => textsIn(child)),
  ),
];

const colonAt = (
  state: Readonly<{ quoted: boolean; offset: number; colon: Option.Option<number> }>,
  segment: string,
): Option.Option<number> => {
  if (state.quoted || Option.isSome(state.colon)) {
    return Option.none();
  }
  return Option.map(Str.indexOf(COLON)(segment), (at) => state.offset + at);
};

const colonIn = (line: string): Option.Option<number> =>
  pipe(
    Str.split(QUOTE)(line),
    Arr.mapAccum(
      { quoted: false, offset: START, colon: Option.none<number>() },
      (state, segment) => {
        const found = colonAt(state, segment);
        return [
          {
            quoted: !state.quoted,
            offset: state.offset + segment.length + STEP,
            colon: Option.match(state.colon, {
              onSome: () => state.colon,
              onNone: () => found,
            }),
          },
          START,
        ] as const;
      },
    ),
    ([state]) => state.colon,
  );

const isContinuation = (line: string): boolean =>
  Str.startsWith(SPACE)(line) || Str.startsWith(TAB)(line);

const nextPropertyStart = (current: number, line: string, span: Span): number => {
  if (isContinuation(line)) {
    return current;
  }
  return span.start;
};

const calendarRangesOf = (text: string): readonly Span[] => {
  const lines = lineSpansOf(text);
  const [, reversedEnds] = Arr.mapAccum(
    Arr.reverse(lines),
    text.length,
    (nextStart, [line, span]) => [nextPropertyStart(nextStart, line, span), nextStart] as const,
  );
  const ends = Arr.reverse(reversedEnds);
  return pipe(
    Arr.zip(lines, ends),
    Arr.flatMap(([[line, span], end]) => {
      if (isContinuation(line)) {
        return [];
      }
      return Option.match(colonIn(line), {
        onNone: () => [],
        onSome: (colon) => {
          const key = Str.toLowerCase(Str.trim(Str.slice(START, colon)(line)));
          if (key === BEGIN_KEY || key === END_KEY) {
            return [];
          }
          return [{ start: span.start + colon + STEP, end }];
        },
      });
    }),
  );
};

const valueUnitsOf = (text: string): readonly Unit[] =>
  Result.try(() => ICAL.Component.fromString(text)).pipe(
    Result.match({
      onFailure: () => [],
      onSuccess: (component) =>
        pipe(
          textsIn(component),
          Arr.map((value) => escaped(value)),
        ),
    }),
    proseUnitsOf({ text, folded: true, ranges: calendarRangesOf(text) }),
  );

/** @hime5 injection-bisect.calendar.ics-parser */
export const icsParser: Parser = {
  format: "ics",
  extensions: [".ics", ".ical", ".ifb"],
  aliases: ["icalendar", "ical"],
  accepts: (text) => /^BEGIN:VCALENDAR\b/mu.test(text),
  unitsOf: valueUnitsOf,
};

/** @hime5 injection-bisect.calendar.vcard-parser */
export const vcardParser: Parser = {
  format: "vcard",
  extensions: [".vcf", ".vcard"],
  aliases: ["vcf"],
  accepts: (text) => /^BEGIN:VCARD\b/mu.test(text),
  unitsOf: valueUnitsOf,
};

/** @hime5 injection-bisect.calendar.parsers */
export const CALENDAR_PARSERS: readonly Parser[] = [icsParser, vcardParser];

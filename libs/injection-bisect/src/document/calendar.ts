import { Predicate, Result, Array as Arr, String as Str, pipe } from "effect";
import ICAL from "ical.js";

import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/** Parsed iCalendar or vCard component from ical.js, with its properties and nested components. */
type Component = InstanceType<typeof ICAL.Component>;

/**
 * Re-applies the iCalendar text escaping to a decoded value so it can be found again in the raw
 * source.
 */
const escaped = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("\\", String.raw`\\`),
    Str.replaceAll(";", String.raw`\;`),
    Str.replaceAll(",", String.raw`\,`),
    Str.replaceAll("\n", String.raw`\n`),
  );

/** Collects every text-typed property value of a component and its nested components. */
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

/**
 * Locates the text values of a calendar or contact file in its folded source as prose units, or
 * none when it does not parse.
 */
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
    proseUnitsOf({ text, folded: true }),
  );

/**
 * Recognizes iCalendar files and splits them into units for their text properties such as summaries
 * and descriptions.
 * @hime5 injection-bisect.calendar.ics-parser
 */
export const icsParser: Parser = {
  format: "ics",
  extensions: [".ics", ".ical", ".ifb"],
  aliases: ["icalendar", "ical"],
  accepts: (text) => /^BEGIN:VCALENDAR\b/mu.test(text),
  unitsOf: valueUnitsOf,
};

/**
 * Recognizes vCard contact files and splits them into units for their text properties.
 * @hime5 injection-bisect.calendar.vcard-parser
 */
export const vcardParser: Parser = {
  format: "vcard",
  extensions: [".vcf", ".vcard"],
  aliases: ["vcf"],
  accepts: (text) => /^BEGIN:VCARD\b/mu.test(text),
  unitsOf: valueUnitsOf,
};

/**
 * Readers of calendar and contact formats, registered together with the other document parsers.
 * @hime5 injection-bisect.calendar.parsers
 */
export const CALENDAR_PARSERS: readonly Parser[] = [icsParser, vcardParser];

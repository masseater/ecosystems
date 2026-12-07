import { parse } from "ass-compiler";
import { Option, Result, Array as Arr, pipe } from "effect";

import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/**
 * Matches the section header every Advanced SubStation Alpha subtitle file starts with, used to
 * detect the format.
 * @hime5 injection-bisect.ass.script-info
 */
const SCRIPT_INFO = /^\[Script Info\]/mu;

/**
 * Collects the title and the dialogue and comment lines of a subtitle file, the text an agent would
 * read, or nothing when it does not parse.
 */
const textsOf = (text: string): readonly string[] =>
  Result.match(
    Result.try(() => parse(text)),
    {
      onFailure: () => [],
      onSuccess: ({ info, events }) => [
        ...Option.toArray(Option.fromNullishOr(info.Title)),
        ...pipe(
          [...events.dialogue, ...events.comment],
          Arr.map(({ Text }) => Text.raw),
        ),
      ],
    },
  );

/** Locates the readable subtitle texts in the file as prose to be split into sentences. */
const assUnitsOf = (text: string): readonly Unit[] => proseUnitsOf({ text })(textsOf(text));

/**
 * Reader for ASS and SSA subtitle files, checking only their spoken lines and comments for injected
 * instructions.
 * @hime5 injection-bisect.ass.parser
 */
export const assParser: Parser = {
  format: "ass",
  extensions: [".ass", ".ssa"],
  aliases: ["ssa"],
  accepts: (text) => SCRIPT_INFO.test(text),
  unitsOf: assUnitsOf,
};

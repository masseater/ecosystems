import { parse } from "ass-compiler";
import { Option, Result, Array as Arr, pipe } from "effect";

import { proseUnitsOf } from "./located.ts";
import type { Parser, Unit } from "./parser.ts";

/** @hime5 injection-bisect.ass.script-info Matches the section header every Advanced SubStation Alpha subtitle file starts with, used to detect the format. */
const SCRIPT_INFO = /^\[Script Info\]/mu;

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

const assUnitsOf = (text: string): readonly Unit[] => proseUnitsOf({ text })(textsOf(text));

/** @hime5 injection-bisect.ass.parser Reader for ASS and SSA subtitle files, checking only their spoken lines and comments for injected instructions. */
export const assParser: Parser = {
  format: "ass",
  extensions: [".ass", ".ssa"],
  aliases: ["ssa"],
  accepts: (text) => SCRIPT_INFO.test(text),
  unitsOf: assUnitsOf,
};

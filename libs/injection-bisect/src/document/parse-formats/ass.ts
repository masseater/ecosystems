import { parse } from "ass-compiler";
import { Option, Result, Array as Arr, pipe } from "effect";

import type { Parser, Unit } from "#/document/parser.ts";

import { proseUnitsOf } from "./located.ts";

/** @hime5 injection-bisect.ass.script-info */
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

/** @hime5 injection-bisect.ass.parser */
export const assParser: Parser = {
  format: "ass",
  extensions: [".ass", ".ssa"],
  aliases: ["ssa"],
  accepts: (text) => SCRIPT_INFO.test(text),
  unitsOf: assUnitsOf,
};

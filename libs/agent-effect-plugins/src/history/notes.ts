import { toJson } from "@r_masseater/quinvaro";
import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

import type { FinishedCall, NotedCall } from "./message.ts";

/** @hime5 agent-effect-plugins.history-notes.first */
const FIRST = 0;

/** @hime5 agent-effect-plugins.history-notes.ellipsis */
const ELLIPSIS = "…";

/** @hime5 agent-effect-plugins.history-notes.value-chars */
const VALUE_CHARS = 200;

/** @hime5 agent-effect-plugins.history-notes.line-input-chars */
const LINE_INPUT_CHARS = 60;

/** @hime5 agent-effect-plugins.history-notes.spaces */
const SPACES = /\s+/gu;

const truncated = (text: string, limit: number): string => {
  if (Str.length(text) <= limit) {
    return text;
  }
  return `${Str.slice(FIRST, limit - ELLIPSIS.length)(text)}${ELLIPSIS}`;
};

const outcomeOf = ({ isError }: FinishedCall): string => {
  if (isError) {
    return "error";
  }
  return "ok";
};

const valueText = ([key, value]: readonly [string, unknown]): string => {
  const text = pipe(
    Option.liftPredicate(value, Predicate.isString),
    Option.getOrElse(() => truncated(toJson(value), VALUE_CHARS)),
  );
  return `${key}=${Str.replaceAll(SPACES, " ")(text)}`;
};

export const noted =
  (inputChars: number) =>
  (call: FinishedCall): NotedCall => ({
    id: call.id,
    tool: call.tool,
    input: truncated(toJson(call.input), inputChars),
    result: `${outcomeOf(call)}, ${String(call.resultChars)} chars (omitted)`,
  });

export const lineOf = (call: FinishedCall): string => {
  const input = pipe(Rec.toEntries(call.input), Arr.map(valueText), Arr.join(" "));
  return `${call.id} ${call.tool} ${truncated(input, LINE_INPUT_CHARS)} → ${outcomeOf(call)} ${String(call.resultChars)}ch`;
};

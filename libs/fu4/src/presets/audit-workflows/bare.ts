import { Option } from "effect";

import { asBare, extractFenced, extracted } from "./expressions.ts";

/** @hime5 fu4.bare.start-offset Offset from which the first fenced expression is searched. */
const START = 0;

export const conditionBare = (raw: string): string =>
  Option.match(extractFenced(raw)(START), {
    onNone: () => asBare(extracted(raw)),
    onSome: (found) => asBare(found.expr),
  });

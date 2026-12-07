import { Option } from "effect";

import { asBare, extractFenced, extracted } from "./expressions.ts";

/**
 * Offset from which the first fenced expression is searched.
 * @hime5 fu4.bare.start-offset
 */
const START = 0;

/** An if condition as a bare expression, whether or not it was written inside a fence. */
export const conditionBare = (raw: string): string =>
  Option.match(extractFenced(raw)(START), {
    onNone: () => asBare(extracted(raw)),
    onSome: (found) => asBare(found.expr),
  });

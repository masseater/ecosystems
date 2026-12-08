import { Predicate } from "effect";

import type { Position } from "#/config/index.ts";

/** @hime5 fu4.sink.sink */
export interface Sink {
  readonly error: (at: Position, message: string) => void;
}

export const reportMissing =
  (sink: Sink) =>
  (value: unknown, at: Position, message: string): void => {
    if (Predicate.isUndefined(value)) {
      sink.error(at, message);
    }
  };

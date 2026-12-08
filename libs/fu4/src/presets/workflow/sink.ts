import { Predicate } from "effect";

import type { Position } from "#/config/index.ts";

/** Collector of parse errors at YAML positions, passed through every workflow parser. */
export interface Sink {
  readonly error: (at: Position, message: string) => void;
}

/** Reports an error at a position when a required value was never set. */
export const reportMissing =
  (sink: Sink) =>
  (value: unknown, at: Position, message: string): void => {
    if (Predicate.isUndefined(value)) {
      sink.error(at, message);
    }
  };

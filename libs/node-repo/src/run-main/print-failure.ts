import { Array as Arr, Console, Effect, pipe } from "effect";
import type { Cause } from "effect";

import { errorAnnotation, inActions } from "./annotation.ts";
import { failureLines } from "./failure-lines.ts";

const written =
  (annotates: boolean) =>
  (line: string): string => {
    if (annotates) {
      return errorAnnotation(line);
    }
    return line;
  };

/** @internal */
export const printFailure =
  (name: string) =>
  <Failure>(cause: Cause.Cause<Failure>): Effect.Effect<void> =>
    Effect.gen(function* print() {
      const annotates = yield* inActions;
      const lines = pipe(cause, failureLines(name), Arr.map(written(annotates)));
      yield* Effect.forEach(lines, (line) => Console.error(line), {
        concurrency: 1,
        discard: true,
      });
    });

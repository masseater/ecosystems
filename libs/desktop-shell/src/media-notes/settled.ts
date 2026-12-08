import type { Schema } from "effect";
import { Effect } from "effect";

import { ApiFailed } from "#/media-notes/media.ts";

/** Result envelope a generated Tauri binding returns, either data or an error message. */
export type Settled<Value> =
  | Readonly<{ status: "ok"; data: Value }>
  | Readonly<{ status: "error"; error: Readonly<{ message: string }> }>;

/** Turns an exception from a backend call into a failure. */
const thrown = (cause: unknown): ApiFailed => ApiFailed.make({ message: String(cause) });

/**
 * Runs a generated backend binding and lifts its envelope into an Effect that fails on an error
 * status.
 */
export const settled = <Value>(
  run: () => Promise<Settled<Value>>,
): Effect.Effect<Value, ApiFailed> =>
  Effect.tryPromise({ try: run, catch: thrown }).pipe(
    Effect.flatMap((answer) => {
      if (answer.status === "ok") {
        return Effect.succeed(answer.data);
      }
      return Effect.fail(ApiFailed.make({ message: answer.error.message }));
    }),
  );

/** Effectful decoder that validates untyped backend data. */
export type Decode<Value> = (input: unknown) => Effect.Effect<Value, Schema.SchemaError>;

/** Runs a generated backend binding and validates its data, reporting any problem as a failure. */
export const settledAs =
  <Value>(decode: Decode<Value>) =>
  (run: () => Promise<Settled<unknown>>): Effect.Effect<Value, ApiFailed> =>
    Effect.suspend(() => settled(run)).pipe(
      Effect.flatMap(decode),
      Effect.catchTag("SchemaError", (cause) => cause.pipe(thrown, Effect.fail)),
    );

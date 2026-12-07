import { Cause, Effect, Schema } from "effect";

/**
 * Local alias of the tagged error constructor, so the error class can be declared without restating
 * the module path.
 */
const taggedError = Schema.TaggedError;

export class RequestFailed extends taggedError<RequestFailed, { readonly brand: unique symbol }>()(
  "RequestFailed",
  {
    reason: Schema.Literals(["NotFound", "Invalid", "Failed"]),
    message: Schema.String,
  },
  { identifier: "RequestFailed" },
) {}

/** Tells whether an unknown failure is already a request failure. */
const isRequestFailed = Schema.is(RequestFailed);

/**
 * Turns any failure into a request failure, keeping one that already is and describing others as a
 * general failure.
 */
export const asRequestFailed = (problem: unknown): RequestFailed => {
  if (isRequestFailed(problem)) {
    return problem;
  }
  return RequestFailed.make({ reason: "Failed", message: Cause.pretty(Cause.fail(problem)) });
};

/**
 * Logs an effect's failure and narrows it to a request failure, so request handlers expose one
 * error type.
 */
export const failed = <Value, Failure, Requirements>(
  effect: Effect.Effect<Value, Failure, Requirements>,
): Effect.Effect<Value, RequestFailed, Requirements> =>
  effect.pipe(
    Effect.tapError((problem) => Effect.logError("request failed", problem)),
    Effect.mapError(asRequestFailed),
  );

import { Array, Cause, Effect, Inspectable, Option, Predicate, Schema, pipe } from "effect";

import { failures, isServerError, responseStatus } from "#/failure.ts";

/** Local alias of the tagged error constructor of Schema. */
const taggedError = Schema.TaggedError;

class HandlerFailed extends taggedError<HandlerFailed, { readonly brand: unique symbol }>()(
  "HandlerFailed",
  { cause: Schema.Unknown },
) {}

/** Fields of an error that are recorded on a span as an exception event. */
type Exception = Readonly<Pick<Error, "name" | "message" | "stack">>;

/**
 * Server span opened for each incoming request, so later code can annotate it.
 * @hime5 workers-otel.span.request-spans
 */
export const requestSpans = new WeakMap<Request, Span>();

/** Turns anything thrown into an exception record, keeping the stack when there is one. */
const exceptionOf = (error: unknown): Exception =>
  pipe(
    Option.liftPredicate(error, Predicate.isError),
    Option.match({
      onNone: () => ({ name: "Error", message: Inspectable.toStringUnknown(error) }),
      onSome: ({ name, message, stack }) =>
        pipe(
          Option.fromUndefinedOr(stack),
          Option.match({
            onNone: () => ({ name, message }),
            onSome: (trace) => ({ name, message, stack: trace }),
          }),
        ),
    }),
  );

/** Marks a span as failed with an error and records it as an exception. */
export const markFailed =
  (error: unknown) =>
  (span: Span): void => {
    const exception = exceptionOf(error);
    span.setStatus({ code: "error", message: exception.message });
    span.setAttribute("error.type", exception.name);
    span.recordException(exception);
  };

/** Marks a span as failed with the first error of an Effect failure cause, if it has one. */
export const markCause =
  (cause: Cause.Cause<unknown>) =>
  (span: Span): void => {
    const error = pipe(
      failures(cause),
      Option.flatMap((failed) => failed.pipe(Cause.prettyErrors, Array.head)),
    );
    if (Option.isSome(error)) {
      markFailed(error.value)(span);
    }
  };

/** Records an HTTP response status on a span and marks it failed on a server error. */
export const recordStatus =
  (status: number) =>
  (span: Span): void => {
    span.setAttribute("http.response.status_code", status);
    if (isServerError(status)) {
      span.setStatus({ code: "error" });
      span.setAttribute("error.type", `${status}`);
    }
  };

/** Records a thrown response as its status and anything else as a failure. */
const markThrown =
  (thrown: unknown) =>
  (span: Span): void => {
    pipe(
      responseStatus(thrown),
      Option.match({ onNone: () => markFailed(thrown), onSome: recordStatus }),
    )(span);
  };

/**
 * Runs a handler and records its result or what it threw on a span before handing the result back.
 */
export const traced =
  <Result>(observe: (result: Result) => (span: Span) => void) =>
  (run: () => PromiseLike<Result> | Result) =>
  (span: Span): Promise<Result> =>
    Effect.runPromise(
      Effect.tryPromise({
        try: () => Promise.resolve(run()),
        catch: (cause) => HandlerFailed.make({ cause }),
      }).pipe(
        Effect.tap((result) =>
          Effect.sync(() => {
            observe(result)(span);
          }),
        ),
        Effect.tapError(({ cause }) =>
          Effect.sync(() => {
            markThrown(cause)(span);
          }),
        ),
        Effect.catchTag("HandlerFailed", ({ cause }) => Effect.die(cause)),
      ),
    );

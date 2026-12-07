import { Array, Cause, Function, Option, Predicate, pipe } from "effect";

/**
 * Status given to a thrown not-found error from the router.
 * @hime5 workers-otel.failure.not-found-status
 */
const NOT_FOUND = 404;

/**
 * Lowest status that counts as a server failure in traces.
 * @hime5 workers-otel.failure.server-error-status
 */
const SERVER_ERROR = 500;

/** Recognizes the router's not-found error by its flag. */
const isNotFound = (thrown: unknown): boolean =>
  Predicate.hasProperty(thrown, "isNotFound") && thrown.isNotFound === true;

/** Reads the HTTP status a thrown value stands for, if it is a response or a not-found error. */
export const responseStatus = (thrown: unknown): Option.Option<number> => {
  if (thrown instanceof Response) {
    return Option.some(thrown.status);
  }
  if (isNotFound(thrown)) {
    return Option.some(NOT_FOUND);
  }
  return Option.none();
};

/** Tells whether a status means the server failed rather than the client. */
export const isServerError = (status: number): boolean => status >= SERVER_ERROR;

/**
 * Decides whether a thrown value should mark the span failed, which redirects and client errors do
 * not.
 */
const isFailure = (thrown: unknown): boolean =>
  pipe(responseStatus(thrown), Option.match({ onNone: Function.constTrue, onSome: isServerError }));

/**
 * Keeps only the reasons of a cause that are real failures, so expected responses do not mark spans
 * as errors.
 */
export const failures = (cause: Cause.Cause<unknown>): Option.Option<Cause.Cause<unknown>> =>
  pipe(
    cause.reasons,
    Array.filter(
      (reason) =>
        (Cause.isFailReason(reason) && isFailure(reason.error)) ||
        (Cause.isDieReason(reason) && isFailure(reason.defect)),
    ),
    Option.liftPredicate(Array.isReadonlyArrayNonEmpty),
    Option.map(Cause.fromReasons),
  );

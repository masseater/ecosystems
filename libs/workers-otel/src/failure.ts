import { Array, Cause, Function, Option, Predicate, pipe } from "effect";

/** @hime5 workers-otel.failure.not-found-status Status given to a thrown not-found error from the router. */
const NOT_FOUND = 404;

/** @hime5 workers-otel.failure.server-error-status Lowest status that counts as a server failure in traces. */
const SERVER_ERROR = 500;

const isNotFound = (thrown: unknown): boolean =>
  Predicate.hasProperty(thrown, "isNotFound") && thrown.isNotFound === true;

export const responseStatus = (thrown: unknown): Option.Option<number> => {
  if (thrown instanceof Response) {
    return Option.some(thrown.status);
  }
  if (isNotFound(thrown)) {
    return Option.some(NOT_FOUND);
  }
  return Option.none();
};

export const isServerError = (status: number): boolean => status >= SERVER_ERROR;

const isFailure = (thrown: unknown): boolean =>
  pipe(responseStatus(thrown), Option.match({ onNone: Function.constTrue, onSome: isServerError }));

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

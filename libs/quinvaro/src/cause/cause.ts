import { Cause, Effect, Option, Predicate, pipe } from "effect";

const messageOf = (failure: unknown): string => {
  if (Predicate.isString(failure)) {
    return failure;
  }
  if (Predicate.hasProperty(failure, "message") && Predicate.isString(failure.message)) {
    return failure.message;
  }
  if (Predicate.hasProperty(failure, "text") && Predicate.isString(failure.text)) {
    return failure.text;
  }
  return String(failure);
};

export const reasonOf = (failure: unknown): string => {
  if (Cause.isCause(failure)) {
    return pipe(
      Cause.findErrorOption(failure),
      Option.match({ onNone: () => Cause.pretty(failure), onSome: messageOf }),
    );
  }
  return messageOf(failure);
};

export const logCause =
  (event: string) =>
  <Failure>(cause: Cause.Cause<Failure>): Effect.Effect<void> =>
    Effect.logError(event, cause);

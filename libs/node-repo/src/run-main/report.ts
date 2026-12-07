import {
  Array as Arr,
  Cause,
  Option,
  Predicate,
  Record as Rec,
  Runtime,
  String as Str,
  pipe,
} from "effect";

/**
 * Field that names the kind of a tagged error, left out of the field list.
 * @hime5 node-repo.report.tag
 */
const TAG = "_tag";

/** Lists the fields of a failure as key and value text. */
const fieldsOf = (failure: unknown): string =>
  pipe(
    Option.liftPredicate(failure, Predicate.isObject),
    Option.map((object): readonly (readonly [string, unknown])[] => Rec.toEntries({ ...object })),
    Option.getOrElse((): readonly (readonly [string, unknown])[] => []),
    Arr.flatMap(([key, value]) =>
      pipe(
        Option.liftPredicate(value, Predicate.isString),
        Option.filter(() => key !== TAG),
        Option.map((text) => `${key}: ${text}`),
        Option.toArray,
      ),
    ),
    Arr.join(", "),
  );

/** Describes a failure by its name and fields. */
const describedOf = <Failure>(reason: Cause.Reason<Failure>, name: string): string =>
  pipe(
    Option.liftPredicate(reason, Cause.isFailReason),
    Option.map((failed) => fieldsOf(failed.error)),
    Option.filter(Str.isNonEmpty),
    Option.match({ onNone: () => name, onSome: (fields) => `${name} (${fields})` }),
  );

/** Writes one failure reason as lines for the terminal. */
const linesOf =
  (serviceName: string) =>
  <Failure>(reason: Cause.Reason<Failure>): readonly string[] =>
    pipe(
      Cause.prettyErrors(Cause.fromReasons([reason])),
      Arr.map((error) => {
        if (Str.isEmpty(error.message)) {
          return `${serviceName}: ${describedOf(reason, error.name)}`;
        }
        if (Cause.isDieReason(reason)) {
          return `${serviceName}: ${error.name}: ${error.message}`;
        }
        return `${serviceName}: ${error.message}`;
      }),
    );

/**
 * Writes the failure of a program as lines, unless it was only interrupted or already reported.
 * @internal
 */
export const reportOf =
  (serviceName: string) =>
  <Failure>(cause: Cause.Cause<Failure>): readonly string[] => {
    if (Cause.hasInterruptsOnly(cause) || !cause.pipe(Cause.squash, Runtime.getErrorReported)) {
      return [];
    }
    return pipe(
      cause.reasons,
      Arr.filter((reason) => !Cause.isInterruptReason(reason)),
      Arr.flatMap(linesOf(serviceName)),
    );
  };

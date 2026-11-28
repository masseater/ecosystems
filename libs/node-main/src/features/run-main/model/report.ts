import { Array as Arr, Cause, Runtime, pipe } from "effect";

const linesOf =
  (serviceName: string) =>
  <Failure>(reason: Cause.Reason<Failure>): readonly string[] =>
    pipe(
      Cause.prettyErrors(Cause.fromReasons([reason])),
      Arr.map((error) => {
        if (Cause.isDieReason(reason)) {
          return `${serviceName}: ${error.name}: ${error.message}`;
        }
        return `${serviceName}: ${error.message}`;
      }),
    );

/** @internal */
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

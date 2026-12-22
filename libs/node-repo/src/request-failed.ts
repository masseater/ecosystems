import { Cause, Effect } from "effect";

/** @hime5 node-repo.request-failed.failure-of */
interface FailureOf<Failed> {
  readonly is: (problem: unknown) => problem is Failed;
  readonly make: (message: string) => Failed;
}

export const failedAs =
  <Failed>({ is, make }: FailureOf<Failed>) =>
  <Value, Failure, Requirements>(
    effect: Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Value, Failed, Requirements> =>
    effect.pipe(
      Effect.tapError((problem) => Effect.logError("request failed", problem)),
      Effect.mapError((problem) => {
        if (is(problem)) {
          return problem;
        }
        return make(Cause.pretty(Cause.fail(problem)));
      }),
    );

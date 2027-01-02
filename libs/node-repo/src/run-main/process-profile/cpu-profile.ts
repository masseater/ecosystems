import type { Profiler } from "node:inspector";
import type { Session } from "node:inspector/promises";

import { Effect } from "effect";

/**
 * @hime5 node-repo.process-profile.cpu-profiler
 * @internal
 */
export interface CpuProfiler {
  readonly cut: Effect.Effect<Profiler.Profile>;
  readonly stop: Effect.Effect<Profiler.Profile>;
}

const begin = (session: Session): Effect.Effect<void> =>
  Effect.promise(() => session.post("Profiler.start"));

const end = (session: Session): Effect.Effect<Profiler.Profile> =>
  Effect.promise(() => session.post("Profiler.stop")).pipe(Effect.map(({ profile }) => profile));

const profilerOf = (session: Session): CpuProfiler => ({
  cut: end(session).pipe(Effect.tap(() => begin(session))),
  stop: end(session).pipe(
    Effect.ensuring(
      Effect.sync(() => {
        session.disconnect();
      }),
    ),
  ),
});

/** @internal */
export const startCpuProfiler = Effect.fnUntraced(function* startCpuProfiler(
  intervalMicros: number,
) {
  const inspector = yield* Effect.promise(() => import("node:inspector/promises"));
  const session = new inspector.Session();
  session.connect();
  yield* Effect.promise(() => session.post("Profiler.enable"));
  yield* Effect.promise(() =>
    session.post("Profiler.setSamplingInterval", { interval: intervalMicros }),
  );
  yield* begin(session);
  return profilerOf(session);
});

import { Clock, Duration, Effect, Ref, Schedule } from "effect";

import { modelName } from "#/model-server/index.ts";
import type { ModelKey } from "#/model-server/index.ts";

/**
 * Milliseconds between checks of whether the server has become idle.
 * @hime5 node-repo.activity.idle-check-millis
 */
const IDLE_CHECK_MILLIS = 100;

/**
 * Interval at which the server checks whether it has become idle.
 * @hime5 node-repo.activity.idle-check
 */
const IDLE_CHECK = Duration.millis(IDLE_CHECK_MILLIS);

/**
 * Amount the in-flight request count changes by when a request starts or ends.
 * @hime5 node-repo.activity.step
 */
const STEP = 1;

/**
 * In-flight request count of a server that is handling nothing.
 * @hime5 node-repo.activity.none
 */
const NONE = 0;

/**
 * What the model server tracks to decide when to exit: requests in flight, the time of the last one
 * and the models it loaded.
 * @internal
 */
export interface Activity {
  readonly active: Ref.Ref<number>;
  readonly last: Ref.Ref<number>;
  readonly models: Ref.Ref<ReadonlySet<string>>;
}

/**
 * Starts activity tracking with no requests in flight and no models loaded.
 * @internal
 */
export const makeActivity = Effect.fnUntraced(function* makeActivity() {
  const now = yield* Clock.currentTimeMillis;
  const active = yield* Ref.make(NONE);
  const last = yield* Ref.make(now);
  const models = yield* Ref.make<ReadonlySet<string>>(new Set());
  return { active, last, models } satisfies Activity;
});

/** Records the end of a request: its time, and one fewer request in flight. */
const touch = (activity: Activity): Effect.Effect<void> =>
  Clock.currentTimeMillis.pipe(
    Effect.flatMap((now) => Ref.set(activity.last, now)),
    Effect.andThen(Ref.update(activity.active, (count) => count - STEP)),
  );

/**
 * Counts an operation as in flight while it runs, so the server does not exit in the middle of it.
 * @internal
 */
export const tracked =
  (activity: Activity) =>
  <Value, Failure>(effect: Effect.Effect<Value, Failure>): Effect.Effect<Value, Failure> =>
    Effect.acquireUseRelease(
      Ref.update(activity.active, (count) => count + STEP),
      () => effect,
      () => touch(activity),
    );

/**
 * Adds a model to those the server reports as loaded.
 * @internal
 */
export const remember =
  (activity: Activity) =>
  (key: ModelKey): Effect.Effect<void> =>
    Ref.update(activity.models, (models) => new Set([...models, modelName(key)]));

/** Tells whether no request is in flight and the last one ended at least the idle duration ago. */
const isIdle = (activity: Activity, idle: Duration.Duration): Effect.Effect<boolean> =>
  Effect.all([Ref.get(activity.active), Ref.get(activity.last), Clock.currentTimeMillis], {
    concurrency: 1,
  }).pipe(
    Effect.map(([active, last, now]) => active === NONE && now - last >= Duration.toMillis(idle)),
  );

/**
 * Waits until the server has been idle for the given duration.
 * @internal
 */
export const untilIdle =
  (idle: Duration.Duration) =>
  (activity: Activity): Effect.Effect<void> =>
    isIdle(activity, idle).pipe(
      Effect.repeat({ schedule: Schedule.spaced(IDLE_CHECK), until: (done) => done }),
      Effect.asVoid,
    );

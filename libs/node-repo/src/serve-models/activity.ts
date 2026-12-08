import { Clock, Duration, Effect, Ref, Schedule } from "effect";

import { modelName } from "#/model-server/index.ts";
import type { ModelKey } from "#/model-server/index.ts";

/** @hime5 node-repo.activity.idle-check-millis Milliseconds between checks of whether the server has become idle. */
const IDLE_CHECK_MILLIS = 100;

/** @hime5 node-repo.activity.idle-check Interval at which the server checks whether it has become idle. */
const IDLE_CHECK = Duration.millis(IDLE_CHECK_MILLIS);

/** @hime5 node-repo.activity.step Amount the in-flight request count changes by when a request starts or ends. */
const STEP = 1;

/** @hime5 node-repo.activity.none In-flight request count of a server that is handling nothing. */
const NONE = 0;

/** @internal */
export interface Activity {
  readonly active: Ref.Ref<number>;
  readonly last: Ref.Ref<number>;
  readonly models: Ref.Ref<ReadonlySet<string>>;
}

/** @internal */
export const makeActivity = Effect.fnUntraced(function* makeActivity() {
  const now = yield* Clock.currentTimeMillis;
  const active = yield* Ref.make(NONE);
  const last = yield* Ref.make(now);
  const models = yield* Ref.make<ReadonlySet<string>>(new Set());
  return { active, last, models } satisfies Activity;
});

const touch = (activity: Activity): Effect.Effect<void> =>
  Clock.currentTimeMillis.pipe(
    Effect.flatMap((now) => Ref.set(activity.last, now)),
    Effect.andThen(Ref.update(activity.active, (count) => count - STEP)),
  );

/** @internal */
export const tracked =
  (activity: Activity) =>
  <Value, Failure>(effect: Effect.Effect<Value, Failure>): Effect.Effect<Value, Failure> =>
    Effect.acquireUseRelease(
      Ref.update(activity.active, (count) => count + STEP),
      () => effect,
      () => touch(activity),
    );

/** @internal */
export const remember =
  (activity: Activity) =>
  (key: ModelKey): Effect.Effect<void> =>
    Ref.update(activity.models, (models) => new Set([...models, modelName(key)]));

const isIdle = (activity: Activity, idle: Duration.Duration): Effect.Effect<boolean> =>
  Effect.all([Ref.get(activity.active), Ref.get(activity.last), Clock.currentTimeMillis], {
    concurrency: 1,
  }).pipe(
    Effect.map(([active, last, now]) => active === NONE && now - last >= Duration.toMillis(idle)),
  );

/** @internal */
export const untilIdle =
  (idle: Duration.Duration) =>
  (activity: Activity): Effect.Effect<void> =>
    isIdle(activity, idle).pipe(
      Effect.repeat({ schedule: Schedule.spaced(IDLE_CHECK), until: (done) => done }),
      Effect.asVoid,
    );

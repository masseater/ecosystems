import { Array as Arr, Clock, Effect, pipe } from "effect";
import { KeyValueStore } from "effect/persistence";
import type { SqlError } from "effect/sql";

import { mergeTallies, talliesIn, usageMetricsOf } from "./metrics.ts";
import type { UsageMetrics } from "./metrics.ts";

/** @hime5 node-repo.usage.drain.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

interface Drain<Failure, Requirements> {
  readonly resource: Readonly<Record<string, string>>;
  readonly send: (metrics: UsageMetrics) => Effect.Effect<boolean, Failure, Requirements>;
}

const talliesOf = Effect.fn(function* talliesOf(
  store: KeyValueStore.KeyValueStore,
  keys: readonly string[],
) {
  const texts = yield* Effect.forEach(keys, (key) => store.get(key), { concurrency: 1 });
  const written = yield* Effect.forEach(pipe(texts, Arr.flatMap(Arr.fromNullishOr)), talliesIn, {
    concurrency: 1,
  });
  return mergeTallies(Arr.flatten(written));
});

const drained = Effect.fn(function* drained<Failure, Requirements>({
  resource,
  send,
}: Drain<Failure, Requirements>): Effect.fn.Return<
  void,
  Failure | KeyValueStore.KeyValueStoreError | SqlError.SqlError,
  KeyValueStore.KeyValueStore | Requirements
> {
  const store = yield* KeyValueStore.KeyValueStore;
  const keys = yield* store.keys;
  const tallies = yield* talliesOf(store, keys);
  const millis = yield* Clock.currentTimeMillis;
  const now = BigInt(millis) * NANOS_PER_MILLI;
  const metrics = usageMetricsOf({ resource, startNanos: now, endNanos: now })(tallies);
  const taken = Arr.isReadonlyArrayEmpty(tallies) || (yield* send(metrics));
  if (taken) {
    yield* Effect.forEach(keys, (key) => store.remove(key), { concurrency: 1, discard: true });
  }
});

/** @stability experimental */
export const drainUsage = <Failure, Requirements>({
  spool,
  ...drain
}: Drain<Failure, Requirements> & Readonly<{ spool: string }>): Effect.Effect<
  void,
  Failure | KeyValueStore.KeyValueStoreError | SqlError.SqlError,
  Requirements
> =>
  Effect.promise(() => import("#/local-state/index.ts")).pipe(
    Effect.flatMap(({ storeAt }) => drained(drain).pipe(Effect.provide([storeAt(spool)]))),
  );

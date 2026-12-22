import { Array as Arr, Clock, Effect, pipe } from "effect";
import { KeyValueStore } from "effect/persistence";
import type { SqlError } from "effect/sql";

import { storeAt } from "#/local-state/index.ts";

import { mergeTallies, talliesIn, usageMetricsOf } from "./metrics.ts";
import type { UsageMetrics } from "./metrics.ts";

/** @hime5 node-repo.usage.drain.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

interface Drain<Failure, Requirements> {
  readonly spool: string;
  readonly resource: Readonly<Record<string, string>>;
  readonly send: (metrics: UsageMetrics) => Effect.Effect<boolean, Failure, Requirements>;
}

/** @stability experimental */
export const drainUsage = <Failure, Requirements>({
  spool,
  resource,
  send,
}: Drain<Failure, Requirements>): Effect.Effect<
  void,
  Failure | KeyValueStore.KeyValueStoreError | SqlError.SqlError,
  Requirements
> =>
  Effect.gen(function* drain() {
    const store = yield* KeyValueStore.KeyValueStore;
    const keys = yield* store.keys;
    const texts = yield* Effect.forEach(keys, (key) => store.get(key), { concurrency: 1 });
    const tallies = pipe(
      texts,
      Arr.flatMap(Arr.fromNullishOr),
      Arr.flatMap(talliesIn),
      mergeTallies,
    );
    const millis = yield* Clock.currentTimeMillis;
    const now = BigInt(millis) * NANOS_PER_MILLI;
    const metrics = usageMetricsOf({ resource, startNanos: now, endNanos: now })(tallies);
    const taken = Arr.isReadonlyArrayEmpty(tallies) || (yield* send(metrics));
    if (taken) {
      yield* Effect.forEach(keys, (key) => store.remove(key), { concurrency: 1, discard: true });
    }
  }).pipe(Effect.provide([storeAt(spool)]));

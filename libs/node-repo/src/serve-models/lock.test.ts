import { NodeFileSystem } from "@effect/platform-node-shared";
import { layer } from "@effect/vitest";
import { Duration, Effect, Exit, FileSystem, Ref } from "effect";
import { expect } from "vite-plus/test";

import type { ModelServerError } from "#/model-server/index.ts";

import { acquireLock } from "./lock.ts";

/** @hime5 node-repo.test.lock.dead-pid Process id near the 32-bit maximum that no running process holds, written into a lock file to make it look abandoned. */
const DEAD_PID = "2147483646";

/** @hime5 node-repo.test.lock.short-millis Milliseconds the quick acquisition waits before giving up on a held lock. */
const SHORT_MILLIS = 200;

/** @hime5 node-repo.test.lock.long-seconds Seconds the patient acquisition waits, long enough for every concurrent holder to get its turn. */
const LONG_SECONDS = 5;

/** @hime5 node-repo.test.lock.hold-millis Milliseconds each concurrent holder keeps the lock, so overlapping holders would be observed. */
const HOLD_MILLIS = 100;

const SHORT = acquireLock(Duration.millis(SHORT_MILLIS));

const LONG = acquireLock(Duration.seconds(LONG_SECONDS));

/** @hime5 node-repo.test.lock.hold Time each holder sleeps inside the lock before leaving. */
const HOLD = Duration.millis(HOLD_MILLIS);

/** @hime5 node-repo.test.lock.step Amount a holder adds to the inside counter on entering and removes on leaving. */
const STEP = 1;

/** @hime5 node-repo.test.lock.nobody Starting value of the counters of current and peak holders. */
const NOBODY = 0;

/** @hime5 node-repo.test.lock.alone Peak number of simultaneous holders expected when the lock serializes them. */
const ALONE = 1;

/** @hime5 node-repo.test.lock.holders Number of holders that race for the lock at once. */
const HOLDERS = 3;

/** @hime5 node-repo.test.lock.fresh-lock Lock path inside a scoped temporary directory, so every case starts without a lock file. */
const freshLock = Effect.gen(function* freshLock() {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* fs.makeTempDirectoryScoped();
  return `${directory}/lock`;
});

const holdOnce = (
  path: string,
  inside: Ref.Ref<number>,
  most: Ref.Ref<number>,
): Effect.Effect<void, ModelServerError, FileSystem.FileSystem> =>
  Effect.gen(function* hold() {
    yield* LONG(path);
    const count = yield* Ref.updateAndGet(inside, (value) => value + STEP);
    yield* Ref.update(most, (value) => Math.max(value, count));
    yield* Effect.sleep(HOLD);
    yield* Ref.update(inside, (value) => value - STEP);
  }).pipe(Effect.scoped);

layer(NodeFileSystem.layer, { excludeTestServices: true })("the socket lock", (it) => {
  it.effect("is released when its scope closes", () =>
    Effect.gen(function* releases() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* freshLock;
      yield* SHORT(path).pipe(Effect.scoped);
      const left = yield* fs.exists(path);

      expect(left).toBe(false);

      yield* SHORT(path).pipe(Effect.scoped);
    }).pipe(Effect.scoped),
  );

  it.effect("lets its holders run one at a time", () =>
    Effect.gen(function* serial() {
      const path = yield* freshLock;
      const inside = yield* Ref.make(NOBODY);
      const most = yield* Ref.make(NOBODY);
      const holders = Array.from({ length: HOLDERS }, () => holdOnce(path, inside, most));
      yield* Effect.all(holders, { concurrency: "unbounded" });
      const peak = yield* Ref.get(most);

      expect(peak).toBe(ALONE);
    }).pipe(Effect.scoped),
  );

  it.effect("takes over a lock left by a dead process", () =>
    Effect.gen(function* stale() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* freshLock;
      yield* fs.writeFileString(path, DEAD_PID);
      yield* SHORT(path).pipe(Effect.scoped);
    }).pipe(Effect.scoped),
  );

  it.effect("times out with the holder when a live process holds it", () =>
    Effect.gen(function* held() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* freshLock;
      const pid = `${globalThis.process.pid}`;
      yield* fs.writeFileString(path, pid);
      const exit = yield* SHORT(path).pipe(Effect.scoped, Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(String(exit)).toContain(`held by ${pid}`);
    }).pipe(Effect.scoped),
  );
});

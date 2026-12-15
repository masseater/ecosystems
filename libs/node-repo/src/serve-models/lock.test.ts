import { NodeFileSystem } from "@effect/platform-node-shared";
import { layer } from "@effect/vitest";
import { Duration, Effect, Exit, FileSystem, Ref } from "effect";
import { expect } from "vite-plus/test";

import type { ModelServerError } from "#/model-server/index.ts";

import { acquireLock } from "./lock.ts";

/** @hime5 node-repo.test.lock.short-millis */
const SHORT_MILLIS = 200;

/** @hime5 node-repo.test.lock.long-seconds */
const LONG_SECONDS = 5;

/** @hime5 node-repo.test.lock.hold-millis */
const HOLD_MILLIS = 100;

const SHORT = acquireLock(Duration.millis(SHORT_MILLIS));

const LONG = acquireLock(Duration.seconds(LONG_SECONDS));

/** @hime5 node-repo.test.lock.hold */
const HOLD = Duration.millis(HOLD_MILLIS);

/** @hime5 node-repo.test.lock.step */
const STEP = 1;

/** @hime5 node-repo.test.lock.nobody */
const NOBODY = 0;

/** @hime5 node-repo.test.lock.alone */
const ALONE = 1;

/** @hime5 node-repo.test.lock.holders */
const HOLDERS = 3;

/** @hime5 node-repo.test.lock.fresh-lock */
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
      const path = yield* freshLock;
      yield* SHORT(path).pipe(Effect.scoped);
      const again = yield* SHORT(path).pipe(Effect.scoped, Effect.exit);

      expect(Exit.isSuccess(again)).toBe(true);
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

  it.effect("times out while another holder keeps it", () =>
    Effect.gen(function* held() {
      const path = yield* freshLock;
      yield* LONG(path);
      const exit = yield* SHORT(path).pipe(Effect.scoped, Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(String(exit)).toContain("held by another process");
    }).pipe(Effect.scoped),
  );
});

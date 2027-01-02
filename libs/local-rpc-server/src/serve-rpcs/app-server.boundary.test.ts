import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, Fiber, FileSystem, Option, Path, Schedule, Schema } from "effect";
import type { PlatformError, Scope } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";
import { Rpc, RpcGroup } from "effect/rpc";
import { TestClock } from "effect/testing";

import { ENDPOINT_FILE } from "#/contract/index.ts";

import { appServer } from "./app-server.ts";

/** @hime5 local-rpc-server.test.app-server.poll */
const POLL = "20 millis";

/** @hime5 local-rpc-server.test.app-server.pings */
const Pings = RpcGroup.make(Rpc.make("Ping", { success: Schema.String }));

/** @hime5 local-rpc-server.test.app-server.handlers */
const handlers = Pings.toLayer({ Ping: () => Effect.succeed("pong") });

const addressIn = Effect.fn(function* addressIn(
  directory: string,
): Effect.fn.Return<Option.Option<string>, never, FileSystem.FileSystem | Path.Path> {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  return yield* fs.readFileString(path.join(directory, ENDPOINT_FILE)).pipe(
    Effect.asSome,
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeedNone),
    Effect.orDie,
  );
});

const sameAddress = Option.makeEquivalence<string>((left, right) => left === right);

const servingFor = (
  directory: string,
  pid: number,
): Effect.Effect<
  Fiber.Fiber<unknown, unknown>,
  never,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  appServer({ rpcs: Pings, directory, parentPid: Option.some(String(pid)) })(handlers).pipe(
    Effect.forkScoped,
  );

const addressOtherThan = (
  directory: string,
  known: Option.Option<string>,
): Effect.Effect<Option.Option<string>, never, FileSystem.FileSystem | Path.Path> =>
  addressIn(directory).pipe(
    Effect.repeat({
      schedule: Schedule.spaced(POLL),
      until: (found) => Option.isSome(found) && !sameAddress(found, known),
    }),
  );

const restartedIn = Effect.fn(function* restartedIn(
  directory: string,
): Effect.fn.Return<
  Option.Option<string>,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path | Scope.Scope
> {
  const app = yield* ChildProcess.make("sleep", ["60"]);
  const old = yield* servingFor(directory, app.pid);
  const first = yield* addressOtherThan(directory, Option.none());
  yield* app.kill();
  yield* servingFor(directory, globalThis.process.pid);
  const second = yield* addressOtherThan(directory, first);
  yield* Fiber.await(old);
  return second;
});

layer(nodeServices)("an app that restarts", (it) => {
  it.effect("keeps the address of its new server when the old one stops later", () =>
    Effect.gen(function* restarts() {
      const fs = yield* FileSystem.FileSystem;
      const directory = yield* fs.makeTempDirectoryScoped();
      const second = yield* restartedIn(directory);
      const kept = yield* addressIn(directory);

      expect(kept).toStrictEqual(second);
    }).pipe(Effect.scoped, TestClock.withLive),
  );
});

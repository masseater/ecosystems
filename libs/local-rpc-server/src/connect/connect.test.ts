import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import {
  Effect,
  Fiber,
  FileSystem,
  Number as Num,
  Option,
  Path,
  Ref,
  Schedule,
  Schema,
} from "effect";
import type { PlatformError, Scope } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { TestClock } from "effect/testing";

import { endpointContract } from "#/contract/index.ts";
import { appServer } from "#/serve-rpcs/index.ts";

import { connect } from "./connect.ts";

/** @hime5 local-rpc-server.test.connect.pings */
const Pings = RpcGroup.make(
  Rpc.make("Ping", { payload: { name: Schema.String }, success: Schema.String }),
);

/** @hime5 local-rpc-server.test.connect.handlers */
const handlers = Pings.toLayer({
  Ping: ({ name }) => Effect.succeed(`hello ${name}`),
});

/** @hime5 local-rpc-server.test.connect.endpoint */
const ENDPOINT = "endpoint.json";

/** @hime5 local-rpc-server.test.connect.initial-read-attempts */
const INITIAL_READ_ATTEMPTS = 0;

/** @hime5 local-rpc-server.test.connect.first-read-attempt */
const FIRST_READ_ATTEMPT = 1;

const decodeEndpoint = Schema.decodeUnknownEffect(Schema.fromJsonString(endpointContract().schema));

const setupDirectory = Effect.fn(function* setupDirectory() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();
  const endpointFile = path.join(directory, ENDPOINT);
  const attempts = yield* Ref.make(INITIAL_READ_ATTEMPTS);
  const readEndpoint = (name: string): Effect.Effect<string, PlatformError.PlatformError> =>
    fs
      .readFileString(path.join(directory, name))
      .pipe(Effect.ensuring(Ref.update(attempts, Num.increment)));
  return { fs, directory, endpointFile, attempts, readEndpoint };
});

const startServer = (
  directory: string,
): Effect.Effect<
  Fiber.Fiber<unknown, unknown>,
  never,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  appServer({ rpcs: Pings, directory, parentPid: Option.none() })(handlers).pipe(Effect.forkScoped);

const existingText = (file: string): Effect.Effect<string, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(file)),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed("")),
    Effect.catchReason("PlatformError", "PermissionDenied", () => Effect.succeed("")),
    Effect.orDie,
  );

const waitEndpoint = (
  file: string,
  previous: string,
): Effect.Effect<string, never, FileSystem.FileSystem> =>
  existingText(file).pipe(
    Effect.repeat({
      schedule: Schedule.forever,
      until: (text) => text !== "" && text !== previous,
    }),
  );

const openServer = Effect.fn(function* openServer(
  directory: string,
  endpointFile: string,
  previous: string,
) {
  const server = yield* startServer(directory);
  const text = yield* waitEndpoint(endpointFile, previous);
  return { server, text };
});

/** @hime5 local-rpc-server.test.connect.waits-for-endpoint */
const waitsForEndpoint = Effect.gen(function* waits() {
  const setup = yield* setupDirectory();
  const client = yield* connect(Pings, setup.readEndpoint);
  const first = yield* client.Ping({ name: "you" }).pipe(Effect.forkScoped);
  yield* Ref.get(setup.attempts).pipe(
    Effect.repeat({
      schedule: Schedule.forever,
      until: (count) => count >= FIRST_READ_ATTEMPT,
    }),
  );
  const server = yield* startServer(setup.directory);
  yield* waitEndpoint(setup.endpointFile, "");
  yield* TestClock.adjust("1 second");
  const firstAnswer = yield* Fiber.join(first);
  yield* Fiber.interrupt(server);

  expect(firstAnswer).toBe("hello you");
}).pipe(Effect.scoped);

/** @hime5 local-rpc-server.test.connect.follows-restart */
const followsRestart = Effect.gen(function* reconnects() {
  const setup = yield* setupDirectory();
  const old = yield* openServer(setup.directory, setup.endpointFile, "");
  const client = yield* connect(Pings, setup.readEndpoint);
  const firstAnswer = yield* client.Ping({ name: "you" });
  const next = yield* openServer(setup.directory, setup.endpointFile, old.text);
  const [oldEndpoint, nextEndpoint] = yield* Effect.all(
    [decodeEndpoint(old.text), decodeEndpoint(next.text)],
    { concurrency: 1 },
  );
  yield* Fiber.interrupt(old.server).pipe(Effect.andThen(TestClock.adjust("1 second")));
  const later = yield* client.Ping({ name: "again" }).pipe(
    Effect.matchEffect({
      onFailure: (error) => Effect.logDebug(error).pipe(Effect.as(Option.none())),
      onSuccess: Effect.succeedSome,
    }),
    Effect.repeat({ schedule: Schedule.forever, until: Option.isSome }),
  );

  expect({
    firstAnswer,
    portsDiffer: oldEndpoint.port !== nextEndpoint.port,
    later,
  }).toStrictEqual({
    firstAnswer: "hello you",
    portsDiffer: true,
    later: Option.some("hello again"),
  });
}).pipe(Effect.scoped);

layer(nodeServices)("connect", (it) => {
  it.effect("waits for an endpoint file that is not there yet", () => waitsForEndpoint);

  it.effect("follows a server that restarted on another port", () => followsRestart);
});

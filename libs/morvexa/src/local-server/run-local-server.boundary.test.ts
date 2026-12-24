import { createServer } from "node:net";
import type { Server } from "node:net";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { localDirectory, once } from "@r_masseater/node-repo/local-state";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
  Option,
  Path,
  Schedule,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError, Scope } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import { TestClock } from "effect/testing";
import { vi } from "vite-plus/test";

import { ENDPOINT_FILE, HOST, ServerEndpoint, urlIn } from "#/contract/index.ts";

import { Greetings, greeter } from "./greeter.test.worklet.ts";

/** @hime5 morvexa.test.run-local-server.file-type */
const FILE_TYPE = 0o1000;

/** @hime5 morvexa.test.run-local-server.owner-only */
const OWNER_ONLY = 0o600;

/** @hime5 morvexa.test.run-local-server.poll */
const POLL = "50 millis";

/** @hime5 morvexa.test.run-local-server.stopping */
const STOPPING = "1 second";

/** @hime5 morvexa.test.run-local-server.any-port */
const ANY_PORT = 0;

/** @hime5 morvexa.test.run-local-server.name-length */
const NAME_LENGTH = 200;

/** @hime5 morvexa.test.run-local-server.greeter-place */
const GREETER_PLACE = {
  owner: "morvexa-test",
  name: pipe(
    new URL("./greeter.test.worklet.ts", import.meta.url).pathname,
    Str.takeRight(NAME_LENGTH),
  ),
};

const stopping = once(GREETER_PLACE, Effect.sleep(STOPPING)).pipe(Effect.forkScoped);

const encodeEndpoint = Schema.encodeEffect(Schema.fromJsonString(ServerEndpoint));

/** @hime5 morvexa.test.run-local-server.services */
type Services =
  | ChildProcessSpawner.ChildProcessSpawner
  | FileSystem.FileSystem
  | Path.Path
  | Scope.Scope;

/** @hime5 morvexa.test.run-local-server.cache */
const freshCache: Effect.Effect<string, PlatformError.PlatformError, Services> = Effect.gen(
  function* freshCache() {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* Effect.acquireRelease(
      fs.makeTempDirectory({ prefix: "morvexa-" }),
      (made) => fs.remove(made, { recursive: true }).pipe(Effect.ignore),
    );
    yield* Effect.acquireRelease(
      Effect.sync(() => vi.stubEnv("XDG_CACHE_HOME", root)),
      () => Effect.sync(() => vi.unstubAllEnvs()),
    );
    return root;
  },
);

const inFreshCache = <Value, Failure>(
  use: (root: string) => Effect.Effect<Value, Failure, Services>,
): Effect.Effect<Value, Failure | PlatformError.PlatformError, Exclude<Services, Scope.Scope>> =>
  freshCache.pipe(
    Effect.flatMap((root) =>
      use(root).pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv()),
      ),
    ),
    Effect.scoped,
    TestClock.withLive,
  );

const endpointFilesIn = Effect.fn(function* endpointFilesIn(root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* fs.readDirectory(root, { recursive: true });
  return pipe(
    files,
    Arr.filter(Str.endsWith(ENDPOINT_FILE)),
    Arr.map((file) => path.join(root, file)),
  );
});

/** @hime5 morvexa.test.run-local-server.solutions */
const FIRST_ANSWER_SOLUTIONS = {
  correct: greeter.ask((client) => client.Greet({ name: "you" }), {
    within: "30 seconds",
    whenStopped: "wait",
  }),
  skipsTheFirst: greeter.ask((client) => client.Greet({ name: "you" }), { within: "30 seconds" }),
};

const opened = (url: string): Effect.Effect<boolean> =>
  Effect.callback((resume) => {
    const socket = new WebSocket(url);
    socket.addEventListener("open", () => {
      socket.close();
      resume(Effect.succeed(true));
    });
    socket.addEventListener("error", () => {
      resume(Effect.succeed(false));
    });
  });

layer(nodeServices)("skill task: run-local-server", (it) => {
  it.effect("the correct solution starts the server and brings its first answer", () =>
    inFreshCache(() =>
      Effect.gen(function* correct() {
        const answer = yield* FIRST_ANSWER_SOLUTIONS.correct;

        expect(answer).toStrictEqual(Option.some("hello you"));
      }),
    ),
  );

  it.effect("without whenStopped the first answer is missing and a later one arrives", () =>
    inFreshCache(() =>
      Effect.gen(function* skips() {
        const first = yield* FIRST_ANSWER_SOLUTIONS.skipsTheFirst;
        const later = yield* FIRST_ANSWER_SOLUTIONS.skipsTheFirst.pipe(
          Effect.repeat({ schedule: Schedule.spaced(POLL), until: Option.isSome }),
        );

        expect([first, later]).toStrictEqual([Option.none(), Option.some("hello you")]);
      }),
    ),
  );
});

const decodeAddress = Schema.decodeUnknownEffect(Schema.Struct({ port: Schema.Int }));

const silentPort: Effect.Effect<number, never, Scope.Scope> = Effect.acquireRelease(
  Effect.callback<Server>((resume) => {
    const server = createServer().listen(ANY_PORT, HOST, () => {
      resume(Effect.succeed(server));
    });
  }),
  (server) => Effect.sync(() => server.close()),
).pipe(
  Effect.map((server) => server.address()),
  Effect.flatMap(decodeAddress),
  Effect.map(({ port }) => port),
  Effect.orDie,
);

const leftAddress = Effect.gen(function* left() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* localDirectory(GREETER_PLACE);
  const endpoint = yield* encodeEndpoint({ port: yield* silentPort, token: "left" });
  yield* fs.writeFileString(path.join(directory, ENDPOINT_FILE), endpoint);
});

layer(nodeServices)("a server that cannot be reached", (it) => {
  it.effect("starts again when the first start gave way to a server that was stopping", () =>
    inFreshCache(() =>
      Effect.gen(function* givesWay() {
        yield* stopping;
        const answer = yield* FIRST_ANSWER_SOLUTIONS.correct;

        expect(answer).toStrictEqual(Option.some("hello you"));
      }),
    ),
  );

  it.effect("starts one when another program that never answers took over its port", () =>
    inFreshCache(() =>
      Effect.gen(function* takenOver() {
        yield* leftAddress;
        const answer = yield* FIRST_ANSWER_SOLUTIONS.correct;

        expect(answer).toStrictEqual(Option.some("hello you"));
      }),
    ),
  );
});

layer(nodeServices)("localServer", (it) => {
  it.effect("only the owner can read the address, and a wrong token is refused", () =>
    inFreshCache((root) =>
      Effect.gen(function* guarded() {
        yield* FIRST_ANSWER_SOLUTIONS.correct;
        const fs = yield* FileSystem.FileSystem;
        const [file = ""] = yield* endpointFilesIn(root);
        const url = yield* fs.readFileString(file).pipe(Effect.flatMap(urlIn));
        const { mode } = yield* fs.stat(file);

        const accepted = yield* Effect.all([opened(url), opened(`${url}0`)], { concurrency: 1 });

        expect(mode % FILE_TYPE).toBe(OWNER_ONLY);
        expect(accepted).toStrictEqual([true, false]);
      }),
    ),
  );

  it.effect("a second server ends at once, and the first stops when nobody asks", () =>
    inFreshCache((root) =>
      Effect.gen(function* single() {
        yield* FIRST_ANSWER_SOLUTIONS.correct;
        const [file = ""] = yield* endpointFilesIn(root);
        yield* greeter.serve(Greetings.toLayer({ Greet: () => Effect.succeed("second") }));
        const exists = FileSystem.FileSystem.pipe(Effect.flatMap((fs) => fs.exists(file)));
        const isServing = yield* exists;
        yield* exists.pipe(
          Effect.repeat({ schedule: Schedule.spaced(POLL), until: (isThere) => !isThere }),
        );
        const left = yield* endpointFilesIn(root);

        expect(isServing).toBe(true);
        expect(left).toStrictEqual([]);
      }),
    ),
  );
});

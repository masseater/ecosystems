import { NodeFileSystem } from "@effect/platform-node-shared";
import { layer } from "@effect/vitest";
import {
  Array as Arr,
  Duration,
  Effect,
  Exit,
  FileSystem,
  Schedule,
  String as Str,
  pipe,
} from "effect";
import { expect } from "vite-plus/test";

import { asQuery, embed, prepare, status, warm } from "./model-server.ts";
import type { EmbedOptions, ServerState } from "./model-server.ts";

/**
 * Short idle time after which the test server exits, so the idle test finishes quickly.
 * @hime5 node-repo.test.model-server.idle-millis
 */
const IDLE_MILLIS = 1500;

/**
 * Wait long enough past the idle time for the server to have exited.
 * @hime5 node-repo.test.model-server.after-idle-millis
 */
const AFTER_IDLE_MILLIS = 4500;

/**
 * Interval between status polls while waiting for a gated model to load.
 * @hime5 node-repo.test.model-server.status-check-millis
 */
const STATUS_CHECK_MILLIS = 20;

/**
 * Polling schedule used while waiting for a gated model to load.
 * @hime5 node-repo.test.model-server.status-check
 */
const STATUS_CHECK = Schedule.spaced(Duration.millis(STATUS_CHECK_MILLIS));

/**
 * Concurrent callers that must end up sharing one server.
 * @hime5 node-repo.test.model-server.callers
 */
const CALLERS = 6;

/**
 * Texts sent at once to check that they are split into batches and kept in order.
 * @hime5 node-repo.test.model-server.list
 */
const LIST = 20;

/**
 * Batch size that does not divide the list evenly, so the last batch is partial.
 * @hime5 node-repo.test.model-server.batch
 */
const BATCH = 7;

/**
 * Texts and batch size above what the server accepts in one request.
 * @hime5 node-repo.test.model-server.over-limit
 */
const OVER_LIMIT = 40;

/**
 * Token limit above what the server allows, so the request is refused.
 * @hime5 node-repo.test.model-server.too-many-tokens
 */
const TOO_MANY_TOKENS = 99_999;

/**
 * Expected count of servers, loaded models and vector dimensions in the tests.
 * @hime5 node-repo.test.model-server.one
 */
const ONE = 1;

/**
 * Vector dimensions and texts in the first embedding request.
 * @hime5 node-repo.test.model-server.two
 */
const TWO = 2;

/**
 * Stand-in for the process id and model count of a server that is not running.
 * @hime5 node-repo.test.model-server.no-pid
 */
const NO_PID = -1;

/** Path of a fake engine script among the model engine fixtures. */
const fixture = (name: string): string =>
  new URL(import.meta.resolve(`./model-engine/fixtures/${name}`)).pathname;

/**
 * Fake engine that loads at once, used by most tests.
 * @hime5 node-repo.test.model-server.engine
 */
const ENGINE = fixture("fake-engine.ts");

/**
 * Fake engine that waits for a gate file before loading, to check that warming returns early.
 * @hime5 node-repo.test.model-server.gated-engine
 */
const GATED_ENGINE = fixture("gated-engine.ts");

/**
 * Server options with a socket and cache in a new temporary directory, so each test gets its own
 * server.
 * @hime5 node-repo.test.model-server.fresh-options
 */
const freshOptions = Effect.gen(function* freshOptions() {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* fs.makeTempDirectoryScoped();
  return {
    socket: `${directory}/s.sock`,
    cache: `${directory}/cache`,
    engine: ENGINE,
    idleMillis: IDLE_MILLIS,
  };
});

/** Server options that each test starts from. */
type Options = Readonly<Effect.Success<typeof freshOptions>>;

/** Asks the server for its status as an effect. */
const stateOf = (options: Options): Effect.Effect<ServerState> =>
  Effect.promise(() => status(options));

/** Requests embeddings from the server as an effect. */
const embedding = (options: EmbedOptions): Effect.Effect<readonly (readonly number[])[]> =>
  Effect.promise(() => embed(options));

/** Process id of a running server, or a stand-in when it is not running. */
const pidOf = (state: ServerState): number => {
  if (state.running) {
    return state.pid;
  }
  return NO_PID;
};

/** Models a running server has loaded, or a stand-in when it is not running. */
const modelCount = (state: ServerState): number => {
  if (state.running) {
    return state.models.length;
  }
  return NO_PID;
};

/**
 * Checks that the first call starts the server and a later call reuses the same process.
 * @hime5 node-repo.test.model-server.reuse-test
 */
const reuseTest = Effect.gen(function* reuse() {
  const options = yield* freshOptions;
  const before = yield* stateOf(options);

  expect(before.running).toBe(false);

  const vectors = yield* embedding({
    ...options,
    texts: [asQuery("ab"), "abcd"],
    dimensions: TWO,
  });

  expect(vectors).toHaveLength(TWO);

  const first = yield* stateOf(options);
  yield* embedding({ ...options, texts: ["x"] });
  const second = yield* stateOf(options);

  expect(pidOf(second)).toBe(pidOf(first));
}).pipe(Effect.scoped);

/**
 * Checks that calls made at the same time all share one server process.
 * @hime5 node-repo.test.model-server.share-test
 */
const shareTest = Effect.gen(function* share() {
  const options = yield* freshOptions;
  const calls = Arr.replicate(embedding({ ...options, texts: ["x"] }), CALLERS);
  yield* Effect.all(calls, { concurrency: "unbounded" });
  const probes = Arr.replicate(stateOf(options), CALLERS);
  const states = yield* Effect.all(probes, {
    concurrency: "unbounded",
  });
  const pids = pipe(states, Arr.map(pidOf));

  expect(new Set(pids).size).toBe(ONE);
}).pipe(Effect.scoped);

/**
 * Checks that a long list is embedded in batches and the vectors keep the order of the texts.
 * @hime5 node-repo.test.model-server.batches-test
 */
const batchesTest = Effect.gen(function* batches() {
  const options = yield* freshOptions;
  const texts = Arr.makeBy(LIST, (index) => Str.repeat(index + ONE)("a"));
  const vectors = yield* embedding({ ...options, texts, batchSize: BATCH, dimensions: ONE });

  expect(pipe(vectors, Arr.map(Arr.length))).toStrictEqual(Arr.replicate(ONE, LIST));
}).pipe(Effect.scoped);

/**
 * Checks that the server exits on its own after staying idle.
 * @hime5 node-repo.test.model-server.idle-test
 */
const idleTest = Effect.gen(function* idle() {
  const options = yield* freshOptions;
  yield* Effect.promise(() => prepare(options));
  const loaded = yield* stateOf(options);

  expect(modelCount(loaded)).toBe(ONE);

  yield* Effect.sleep(Duration.millis(AFTER_IDLE_MILLIS));
  const after = yield* stateOf(options);

  expect(after.running).toBe(false);
}).pipe(Effect.scoped);

/**
 * Checks that warming returns before the model has loaded and that it loads afterwards.
 * @hime5 node-repo.test.model-server.warming-test
 */
const warmingTest = Effect.gen(function* warming() {
  const fs = yield* FileSystem.FileSystem;
  const fresh = yield* freshOptions;
  const gate = `${fresh.cache}.gate`;
  const options = { ...fresh, engine: GATED_ENGINE, model: gate };
  yield* Effect.promise(() => warm(options));
  const early = yield* stateOf(options);

  expect(modelCount(early)).toBe(ONE - ONE);

  yield* fs.writeFileString(gate, "");
  const later = yield* stateOf(options).pipe(
    Effect.repeat({
      schedule: STATUS_CHECK,
      until: (state) => modelCount(state) === ONE,
    }),
  );

  expect(modelCount(later)).toBe(ONE);
}).pipe(Effect.scoped);

/**
 * Checks that requests over the token or batch limits fail.
 * @hime5 node-repo.test.model-server.limits-test
 */
const limitsTest = Effect.gen(function* limits() {
  const options = yield* freshOptions;
  const tokens = yield* embedding({
    ...options,
    texts: ["x"],
    maxTokens: TOO_MANY_TOKENS,
  }).pipe(Effect.exit);

  expect(Exit.isFailure(tokens)).toBe(true);

  const texts = Arr.replicate("x", OVER_LIMIT);
  const many = yield* embedding({ ...options, texts, batchSize: OVER_LIMIT }).pipe(Effect.exit);

  expect(Exit.isFailure(many)).toBe(true);
}).pipe(Effect.scoped);

layer(NodeFileSystem.layer, { excludeTestServices: true })("the client", (it) => {
  it.effect("starts the server on the first call and reuses it later", () => reuseTest);

  it.effect("shares one server between calls made at the same time", () => shareTest);

  it.effect("splits a long list into batches and keeps the order", () => batchesTest);

  it.effect("lets the server exit after it has been idle", () => idleTest);

  it.effect("returns from warm before the model loads", () => warmingTest);

  it.effect("refuses a request over the limits", () => limitsTest);
});

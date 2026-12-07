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

const IDLE_MILLIS = 1500;
const AFTER_IDLE_MILLIS = 4500;
const STATUS_CHECK_MILLIS = 20;
const STATUS_CHECK = Schedule.spaced(Duration.millis(STATUS_CHECK_MILLIS));
const CALLERS = 6;
const LIST = 20;
const BATCH = 7;
const OVER_LIMIT = 40;
const TOO_MANY_TOKENS = 99_999;
const ONE = 1;
const TWO = 2;
const NO_PID = -1;
const fixture = (name: string): string =>
  new URL(import.meta.resolve(`../entities/model-engine/model/fixtures/${name}`)).pathname;
const ENGINE = fixture("fake-engine.ts");
const GATED_ENGINE = fixture("gated-engine.ts");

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

type Options = Readonly<Effect.Success<typeof freshOptions>>;

const stateOf = (options: Options): Effect.Effect<ServerState> =>
  Effect.promise(() => status(options));

const embedding = (options: EmbedOptions): Effect.Effect<readonly (readonly number[])[]> =>
  Effect.promise(() => embed(options));

const pidOf = (state: ServerState): number => {
  if (state.running) {
    return state.pid;
  }
  return NO_PID;
};

const modelCount = (state: ServerState): number => {
  if (state.running) {
    return state.models.length;
  }
  return NO_PID;
};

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

const batchesTest = Effect.gen(function* batches() {
  const options = yield* freshOptions;
  const texts = Arr.makeBy(LIST, (index) => Str.repeat(index + ONE)("a"));
  const vectors = yield* embedding({ ...options, texts, batchSize: BATCH, dimensions: ONE });

  expect(pipe(vectors, Arr.map(Arr.length))).toStrictEqual(Arr.replicate(ONE, LIST));
}).pipe(Effect.scoped);

const idleTest = Effect.gen(function* idle() {
  const options = yield* freshOptions;
  yield* Effect.promise(() => prepare(options));
  const loaded = yield* stateOf(options);

  expect(modelCount(loaded)).toBe(ONE);

  yield* Effect.sleep(Duration.millis(AFTER_IDLE_MILLIS));
  const after = yield* stateOf(options);

  expect(after.running).toBe(false);
}).pipe(Effect.scoped);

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

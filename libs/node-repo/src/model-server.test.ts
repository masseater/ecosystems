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

type EmbedOptions = Parameters<typeof embed>[0];
type ServerState = Awaited<ReturnType<typeof status>>;

/** @hime5 node-repo.test.model-server.idle-millis */
const IDLE_MILLIS = 1500;

/** @hime5 node-repo.test.model-server.after-idle-millis */
const AFTER_IDLE_MILLIS = 4500;

/** @hime5 node-repo.test.model-server.status-check-millis */
const STATUS_CHECK_MILLIS = 20;

/** @hime5 node-repo.test.model-server.status-check */
const STATUS_CHECK = Schedule.spaced(Duration.millis(STATUS_CHECK_MILLIS));

/** @hime5 node-repo.test.model-server.callers */
const CALLERS = 6;

/** @hime5 node-repo.test.model-server.list */
const LIST = 20;

/** @hime5 node-repo.test.model-server.batch */
const BATCH = 7;

/** @hime5 node-repo.test.model-server.over-limit */
const OVER_LIMIT = 40;

/** @hime5 node-repo.test.model-server.too-many-tokens */
const TOO_MANY_TOKENS = 99_999;

/** @hime5 node-repo.test.model-server.one */
const ONE = 1;

/** @hime5 node-repo.test.model-server.two */
const TWO = 2;

/** @hime5 node-repo.test.model-server.probe-signal */
const PROBE_SIGNAL = 0;

/** @hime5 node-repo.test.model-server.no-pid */
const NO_PID = -1;

/** @hime5 node-repo.test.model-server.fake-engine-source */
const FAKE_ENGINE_SOURCE = `import { Duration, Effect, Layer } from "${import.meta.resolve("effect")}";
import { Engine } from "${import.meta.resolve("#/model-engine/index.ts")}";

const WORK = Duration.millis(200);
const SECOND = 1;
const THIRD = 0;

export const layer = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.sleep(WORK),
    embed: ({ texts }) =>
      Effect.sleep(WORK).pipe(Effect.as(texts.map((text) => [text.length, SECOND, THIRD]))),
  }),
);
`;

/** @hime5 node-repo.test.model-server.gated-engine-source */
const GATED_ENGINE_SOURCE = `import { NodeFileSystem } from "${import.meta.resolve("@effect/platform-node-shared")}";
import { Duration, Effect, FileSystem, Layer, Schedule } from "${import.meta.resolve("effect")}";
import { Engine } from "${import.meta.resolve("#/model-engine/index.ts")}";
import { ModelServerError } from "${import.meta.resolve("#/model-server/index.ts")}";

const CHECK = Duration.millis(20);

export const layer = Layer.effect(
  Engine,
  Effect.gen(function* gatedEngine() {
    const fs = yield* FileSystem.FileSystem;
    return Engine.of({
      load: ({ model }) =>
        fs.exists(model).pipe(
          Effect.repeat({ schedule: Schedule.spaced(CHECK), until: (open) => open }),
          Effect.asVoid,
          Effect.mapError((cause) => ModelServerError.make({ message: String(cause) })),
        ),
      embed: ({ texts }) => Effect.succeed(texts.map((text) => [text.length])),
    });
  }),
).pipe(Layer.provide(NodeFileSystem.layer));
`;

const pidOf = (state: ServerState): number => {
  if (state.running) {
    return state.pid;
  }
  return NO_PID;
};

const isAlive = (pid: number): Effect.Effect<boolean> =>
  Effect.try({
    try: () => pid !== NO_PID && process.kill(pid, PROBE_SIGNAL),
    catch: () => pid,
  }).pipe(Effect.orElseSucceed(() => false));

const exited = (pid: number): Effect.Effect<boolean> =>
  isAlive(pid).pipe(Effect.repeat({ schedule: STATUS_CHECK, until: (alive) => !alive }));

const freshOptionsWith = Effect.fn(function* makeOptions(source: string) {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* fs.makeTempDirectoryScoped();
  const engine = `${directory}/engine.ts`;
  yield* fs.writeFileString(engine, source);
  const options = {
    socket: `${directory}/s.sock`,
    cache: `${directory}/cache`,
    engine,
    idleMillis: IDLE_MILLIS,
  };
  yield* Effect.addFinalizer(() =>
    Effect.promise(() => status(options)).pipe(
      Effect.flatMap((state) => exited(pidOf(state))),
      Effect.timeoutOption(Duration.millis(AFTER_IDLE_MILLIS)),
    ),
  );
  return options;
});

/** @hime5 node-repo.test.model-server.fresh-options */
const freshOptions = freshOptionsWith(FAKE_ENGINE_SOURCE);

type Options = Readonly<Effect.Success<typeof freshOptions>>;

const stateOf = (options: Options): Effect.Effect<ServerState> =>
  Effect.promise(() => status(options));

const embedding = (options: EmbedOptions): Effect.Effect<readonly (readonly number[])[]> =>
  Effect.promise(() => embed(options));

const modelCount = (state: ServerState): number => {
  if (state.running) {
    return state.models.length;
  }
  return NO_PID;
};

/** @hime5 node-repo.test.model-server.reuse-test */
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

/** @hime5 node-repo.test.model-server.share-test */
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

/** @hime5 node-repo.test.model-server.batches-test */
const batchesTest = Effect.gen(function* batches() {
  const options = yield* freshOptions;
  const texts = Arr.makeBy(LIST, (index) => Str.repeat(index + ONE)("a"));
  const vectors = yield* embedding({ ...options, texts, batchSize: BATCH, dimensions: ONE });

  expect(pipe(vectors, Arr.map(Arr.length))).toStrictEqual(Arr.replicate(ONE, LIST));
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.model-server.idle-test */
const idleTest = Effect.gen(function* idle() {
  const options = yield* freshOptions;
  yield* Effect.promise(() => prepare(options));
  const loaded = yield* stateOf(options);

  expect(modelCount(loaded)).toBe(ONE);

  yield* Effect.sleep(Duration.millis(AFTER_IDLE_MILLIS));
  const after = yield* stateOf(options);

  expect(after.running).toBe(false);
}).pipe(Effect.scoped);

/** @hime5 node-repo.test.model-server.warming-test */
const warmingTest = Effect.gen(function* warming() {
  const fs = yield* FileSystem.FileSystem;
  const fresh = yield* freshOptionsWith(GATED_ENGINE_SOURCE);
  const gate = `${fresh.cache}.gate`;
  const options = { ...fresh, model: gate };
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

/** @hime5 node-repo.test.model-server.limits-test */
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

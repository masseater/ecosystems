import { NodeFileSystem, NodePath } from "@effect/platform-node-shared";
import { layer } from "@effect/vitest";
import {
  Array as Arr,
  Duration,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  Layer,
  Option,
  Order,
} from "effect";
import { expect } from "vite-plus/test";

import { Engine } from "#/entities/engine/index.ts";
import { probe, withClient, ModelServerError } from "#/shared/api/index.ts";
import type { EmbedPayload, ModelKey } from "#/shared/api/index.ts";
import type { Location } from "#/shared/config/index.ts";

import { serve } from "./serve.ts";

const LONG_IDLE_MINUTES = 1;
const SHORT_IDLE_MILLIS = 300;
const LONG_IDLE = Duration.minutes(LONG_IDLE_MINUTES);
const SHORT_IDLE = Duration.millis(SHORT_IDLE_MILLIS);
const ON = 1;
const OFF = 0;
const VECTOR = [ON, OFF];
const FAILING = "fail";
const MAX_TOKENS = 16;
const LOADED: ModelKey = { model: "m", dtype: "q4" };
const WARMED: ModelKey = { model: "w", dtype: "q4" };

const engine = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.void,
    embed: ({ texts }) =>
      Effect.succeed(texts).pipe(
        Effect.filterOrFail(
          (all) => !Arr.contains(all, FAILING),
          () => ModelServerError.make({ message: "engine failed" }),
        ),
        Effect.map(Arr.map(() => VECTOR)),
      ),
  }),
);

const services = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, engine);
type Services = Layer.Success<typeof services>;

const freshLocation = Effect.gen(function* freshLocation() {
  const fs = yield* FileSystem.FileSystem;
  const directory = yield* fs.makeTempDirectoryScoped();
  return { socket: `${directory}/s.sock`, cache: `${directory}/cache` };
});

const embedBody = (texts: readonly string[]): EmbedPayload => ({
  ...LOADED,
  texts,
  maxTokens: MAX_TOKENS,
});

const runServer = (
  location: Location,
): Effect.Effect<Fiber.Fiber<boolean, unknown>, never, Services> =>
  serve({ location, idle: LONG_IDLE }).pipe(Effect.scoped, Effect.forkChild);

const answersTest = Effect.gen(function* answers() {
  const location = yield* freshLocation;
  const running = yield* runServer(location);
  const models = yield* withClient({
    socket: location.socket,
    onOpenError: Option.some(Effect.void),
    use: (client) =>
      Effect.gen(function* calls() {
        const before = yield* client.Status();
        expect(before.models).toStrictEqual([]);
        yield* client.Load(LOADED);
        yield* client.Warm(WARMED);
        const vectors = yield* client.Embed(embedBody(["a", "b"]));
        expect(vectors).toStrictEqual([VECTOR, VECTOR]);
        const failed = yield* Effect.exit(client.Embed(embedBody([FAILING])));
        expect(Exit.isFailure(failed)).toBe(true);
        const after = yield* client.Status();
        return after.models;
      }),
  });
  expect(Arr.sort(models, Order.String)).toStrictEqual(["m@q4", "w@q4"]);
  yield* Fiber.interrupt(running);
}).pipe(Effect.scoped);

const secondTest = Effect.gen(function* second() {
  const location = yield* freshLocation;
  const running = yield* runServer(location);
  yield* withClient({
    socket: location.socket,
    onOpenError: Option.some(Effect.void),
    use: (client) => client.Status(),
  });
  const started = yield* serve({ location, idle: LONG_IDLE }).pipe(Effect.scoped);
  expect(started).toBe(false);
  yield* Fiber.interrupt(running);
}).pipe(Effect.scoped);

const idleTest = Effect.gen(function* idle() {
  const location = yield* freshLocation;
  const started = yield* serve({ location, idle: SHORT_IDLE }).pipe(Effect.scoped);
  expect(started).toBe(true);
  const after = yield* probe(location.socket);
  expect(Option.isNone(after)).toBe(true);
}).pipe(Effect.scoped);

layer(services, { excludeTestServices: true })("the model server", (it) => {
  it.effect("answers status, load, warm and embed", () => answersTest);
  it.effect("returns at once when another server holds the socket", () => secondTest);
  it.effect("stops when idle and its socket stops answering", () => idleTest);
});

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

import { Engine } from "#/model-engine/index.ts";
import { probe, withClient, ModelServerError } from "#/model-server/index.ts";
import type { EmbedPayload, ModelKey, Location } from "#/model-server/index.ts";

import { serve } from "./serve.ts";

/** @hime5 node-repo.test.serve.long-idle-minutes Idle minutes long enough that the server stays up for the whole test. */
const LONG_IDLE_MINUTES = 1;

/** @hime5 node-repo.test.serve.short-idle-millis Idle milliseconds short enough that the idle case sees the server stop. */
const SHORT_IDLE_MILLIS = 300;

/** @hime5 node-repo.test.serve.long-idle Idle timeout that keeps the server running during the request cases. */
const LONG_IDLE = Duration.minutes(LONG_IDLE_MINUTES);

/** @hime5 node-repo.test.serve.short-idle Idle timeout after which the server must stop and release its socket. */
const SHORT_IDLE = Duration.millis(SHORT_IDLE_MILLIS);

/** @hime5 node-repo.test.serve.on Vector component value for a set dimension in the fake embeddings. */
const ON = 1;

/** @hime5 node-repo.test.serve.off Vector component value for an unset dimension in the fake embeddings. */
const OFF = 0;

/** @hime5 node-repo.test.serve.vector Embedding the fake engine returns for every text. */
const VECTOR = [ON, OFF];

/** @hime5 node-repo.test.serve.failing Text that makes the fake engine fail, to check that an embed error reaches the client. */
const FAILING = "fail";

/** @hime5 node-repo.test.serve.max-tokens Token limit sent with the embed requests. */
const MAX_TOKENS = 16;

/** @hime5 node-repo.test.serve.loaded Model the client loads explicitly and embeds with. */
const LOADED: ModelKey = { model: "m", dtype: "q4" };

/** @hime5 node-repo.test.serve.warmed Model the client only warms, to check it is still listed as running. */
const WARMED: ModelKey = { model: "w", dtype: "q4" };

/** @hime5 node-repo.test.serve.engine Fake model engine that loads instantly and returns a fixed vector per text, failing on the marker text. */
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

/** @hime5 node-repo.test.serve.services File system, path and fake engine services the server tests run with. */
const services = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, engine);

type Services = Layer.Success<typeof services>;

/** @hime5 node-repo.test.serve.fresh-location Gives each test its own socket and cache paths in a scoped temporary directory. */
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

/** @hime5 node-repo.test.serve.answers-test Checks that the server answers status, load, warm and embed, reports engine failures and lists both models afterwards. */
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

/** @hime5 node-repo.test.serve.second-test Checks that a second server returns at once without starting when another already holds the socket. */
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

/** @hime5 node-repo.test.serve.idle-test Checks that an idle server stops on its own and its socket no longer answers. */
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

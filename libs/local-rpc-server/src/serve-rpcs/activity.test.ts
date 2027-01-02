import { expect, layer } from "@effect/vitest";
import { Deferred, Effect, Fiber, Queue, Ref } from "effect";
import { RpcSerialization, RpcServer } from "effect/rpc";
import { TestClock } from "effect/testing";

import { untilIdle, watchedProtocol } from "./activity.ts";

/** @hime5 local-rpc-server.test.activity.client-id */
const CLIENT_ID = 1;

/** @hime5 local-rpc-server.test.activity.answered */
const ANSWERED = "answered";

/** @hime5 local-rpc-server.test.activity.waiting */
const WAITING = Effect.sleep("1 millis").pipe(Effect.as("waiting"));

/** @hime5 local-rpc-server.test.activity.protocol */
const fakeProtocol = Effect.gen(function* protocol() {
  const serialization = yield* RpcSerialization.RpcSerialization;
  const clients = yield* Ref.make<ReadonlySet<number>>(new Set());
  return RpcServer.Protocol.of({
    run: Effect.fn(function* run(answer) {
      yield* answer(CLIENT_ID, { _tag: "Ping" });
      return yield* Effect.never;
    }),
    disconnects: yield* Queue.make<number>(),
    send: () => Effect.void,
    end: () => Effect.void,
    clientIds: Ref.get(clients),
    initialMessage: Effect.succeedNone,
    supportsAck: false,
    supportsTransferables: false,
    supportsSpanPropagation: false,
    supportsNotifications: false,
    codecFor: serialization.codecFor,
  });
});

/** @hime5 local-rpc-server.test.activity.watched */
const watchedForTest = Effect.gen(function* watched() {
  const protocol = yield* fakeProtocol;
  return yield* watchedProtocol(protocol);
});

layer(RpcSerialization.layerJsonRpc())("watchedProtocol and untilIdle", (it) => {
  it.effect("measures the idle time from the last request, not from the start", () =>
    Effect.gen(function* idle() {
      const watched = yield* watchedForTest;
      const answered = yield* Deferred.make<typeof ANSWERED>();
      yield* TestClock.adjust("5 seconds");
      yield* watched.protocol
        .run(() => Deferred.succeed(answered, ANSWERED))
        .pipe(Effect.forkScoped);
      yield* Deferred.await(answered);
      yield* TestClock.adjust("3 seconds");
      const racing = yield* untilIdle("4 seconds")(watched).pipe(
        Effect.as("idle"),
        Effect.race(WAITING),
        Effect.forkScoped,
      );
      yield* TestClock.adjust("1 millis");
      const result = yield* Fiber.join(racing);

      expect(result).toBe("waiting");
    }).pipe(Effect.scoped),
  );
});

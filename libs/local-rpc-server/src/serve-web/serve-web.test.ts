import { expect, layer } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { FetchHttpClient, HttpClient } from "effect/http";
import { TestClock } from "effect/testing";

import { serveWeb } from "./serve-web.ts";

/** @hime5 local-rpc-server.test.serve-web.answered */
const answered = Effect.gen(function* answered() {
  const address = yield* serveWeb((request) =>
    Promise.resolve(new Response(new URL(request.url).pathname)),
  );
  const { text } = yield* HttpClient.get(new URL("/callback", address));
  return { address, body: yield* text };
}).pipe(Effect.scoped);

layer(FetchHttpClient.layer)("serveWeb", (it) => {
  it.effect("the handler answers at the address until the scope closes", () =>
    Effect.gen(function* answers() {
      const { address, body } = yield* answered;
      const closed = yield* Effect.exit(HttpClient.get(address));

      expect(address.hostname).toBe("127.0.0.1");
      expect(body).toBe("/callback");
      expect(Exit.isFailure(closed)).toBe(true);
    }).pipe(TestClock.withLive),
  );
});

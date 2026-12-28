import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { urlIn } from "./endpoint.ts";

it.effect("the port and the token of an endpoint file become the address to connect to", () =>
  Effect.gen(function* address() {
    const url = yield* urlIn('{"port":49152,"token":"a b&c"}');

    expect(url).toBe("ws://127.0.0.1:49152/?token=a%20b%26c");
  }),
);

it.effect("a file that is not an endpoint is refused", () =>
  Effect.gen(function* refused() {
    const failure = yield* Effect.flip(urlIn("{}"));

    expect(failure).toHaveProperty("_tag", "SchemaError");
  }),
);

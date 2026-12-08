import { Effect, ManagedRuntime } from "effect";
import type { HttpClientError } from "effect/http";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { afterAll, expect, test } from "vite-plus/test";

import type { ReceiverNotRunning } from "./vitest-otlp.ts";
import { receiverAddress } from "./vitest-otlp.ts";

/**
 * Runtime with a fetch-based HTTP client for posting raw bodies to the local receiver, disposed
 * after the tests.
 * @hime5 workers-otel.test.vitest-otlp-receiver.client
 */
const client = ManagedRuntime.make(FetchHttpClient.layer);

afterAll(() => client.dispose());

/**
 * Status the receiver answers when the body is not OTLP.
 * @hime5 workers-otel.test.vitest-otlp-receiver.http-bad-request
 */
const HTTP_BAD_REQUEST = 400;

/**
 * Status the receiver answers for a path that is not a signal endpoint.
 * @hime5 workers-otel.test.vitest-otlp-receiver.http-not-found
 */
const HTTP_NOT_FOUND = 404;

/** Posts a raw body to a path of the receiver and returns the response status. */
const post = (
  path: string,
  body: string,
  contentType: string,
): Effect.Effect<
  number,
  ReceiverNotRunning | HttpClientError.HttpClientError,
  HttpClient.HttpClient
> =>
  receiverAddress.pipe(
    Effect.flatMap(({ httpEndpoint }) =>
      HttpClient.execute(
        HttpClientRequest.post(`${httpEndpoint}${path}`).pipe(
          HttpClientRequest.bodyText(body, contentType),
        ),
      ),
    ),
    Effect.map((response) => response.status),
  );

test("an unknown path is not found", () =>
  Effect.gen(function* unknownPath() {
    const status = yield* post("/v1/profiles", "{}", "application/json");

    expect(status).toBe(HTTP_NOT_FOUND);
  }).pipe(client.runPromise));

test("a body that is not OTLP is rejected", () =>
  Effect.gen(function* notOtlp() {
    const status = yield* post("/v1/traces", "not json", "application/json");

    expect(status).toBe(HTTP_BAD_REQUEST);
  }).pipe(client.runPromise));

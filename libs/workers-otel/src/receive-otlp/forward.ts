import { connect } from "node:http2";

import { Effect, MutableRef, Option } from "effect";

import { ForwardFailed } from "./forward-failed.ts";
import { GrpcStatus, frame } from "./grpc.ts";
import type { Endpoint } from "./protocol.ts";

/** Error naming the collector a forward to failed and why. */
const failure =
  (origin: string) =>
  (reason: string): ForwardFailed =>
    ForwardFailed.make({ message: `${origin}: ${reason}` });

/** Error for a collector whose connection or stream broke. */
const causedBy =
  (origin: string) =>
  (cause: unknown): ForwardFailed =>
    failure(origin)(String(cause));

/** Reads the gRPC status from response headers or trailers. */
const statusOf = (headers: Readonly<Record<string, unknown>>): Option.Option<string> =>
  Option.map(Option.fromNullishOr(headers["grpc-status"]), String);

/** Fails unless the collector answered with an OK gRPC status. */
const outcome =
  (origin: string) =>
  (status: Option.Option<string>): Effect.Effect<void, ForwardFailed> =>
    Effect.fromOption(status).pipe(
      Effect.mapError(() => failure(origin)("no grpc-status")),
      Effect.filterOrFail(
        (code) => code === GrpcStatus.ok,
        (code) => failure(origin)(`grpc-status ${code}`),
      ),
      Effect.asVoid,
    );

/** HTTP/2 headers of a gRPC export call to a collector's endpoint. */
const requestHeaders = (endpoint: Endpoint): Readonly<Record<string, string>> => ({
  ":method": "POST",
  ":path": endpoint.grpcPath,
  "content-type": "application/grpc",
  te: "trailers",
});

/** Sends one export to a collector over gRPC and checks the status it returns. */
const exportTo =
  (origin: string, endpoint: Endpoint) =>
  (message: Uint8Array): Effect.Effect<void, ForwardFailed> =>
    Effect.acquireUseRelease(
      Effect.sync(() => connect(origin)),
      (session) =>
        Effect.callback<Option.Option<string>, ForwardFailed>((resume) => {
          const status = MutableRef.make(Option.none<string>());
          const remember = (headers: Readonly<Record<string, unknown>>): void => {
            MutableRef.update(
              status,
              Option.orElse(() => statusOf(headers)),
            );
          };
          const broken = (cause: unknown): void => {
            resume(Effect.fail(causedBy(origin)(cause)));
          };
          session.on("error", broken);
          session
            .request(requestHeaders(endpoint))
            .on("response", remember)
            .on("trailers", remember)
            .on("error", broken)
            .on("close", () => {
              status.pipe(MutableRef.get, Effect.succeed, resume);
            })
            .resume()
            .end(frame(message));
        }).pipe(Effect.flatMap(outcome(origin))),
      (session) =>
        Effect.sync(() => {
          session.close();
        }),
    );

/** Sends an export to every configured collector in turn. */
export const forwardTo =
  (origins: readonly string[]) =>
  (endpoint: Endpoint) =>
  (message: Uint8Array): Effect.Effect<void, ForwardFailed> =>
    Effect.forEach(origins, (origin) => exportTo(origin, endpoint)(message), {
      concurrency: 1,
      discard: true,
    }).pipe(Effect.withSpan("vitest-otlp.forward"));

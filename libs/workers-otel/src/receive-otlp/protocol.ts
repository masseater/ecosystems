import type { DescMessage, JsonValue, Message } from "@bufbuild/protobuf";
import { create, fromBinary, fromJson, toBinary, toJson } from "@bufbuild/protobuf";
import { Effect, Option, Predicate, Schema } from "effect";

import { hexIdsToBase64, normalize } from "#/normalize.ts";
import {
  ExportLogsServiceRequestSchema,
  ExportLogsServiceResponseSchema,
  ExportMetricsServiceRequestSchema,
  ExportMetricsServiceResponseSchema,
  ExportTraceServiceRequestSchema,
  ExportTraceServiceResponseSchema,
} from "#/otlp-proto/index.ts";
import type { SignalKey } from "#/telemetry/index.ts";

import type { ForwardFailed } from "./forward-failed.ts";

/**
 * Schema constructor for tagged errors, held in a local so the error class below can name it in its
 * extends clause.
 */
const taggedError = Schema.TaggedError;

export class MalformedExport extends taggedError<
  MalformedExport,
  { readonly brand: unique symbol }
>()("MalformedExport", { message: Schema.String }) {}

/**
 * One OTLP signal the receiver accepts: its HTTP and gRPC paths and the protobuf messages of its
 * request and reply.
 */
export interface Endpoint {
  readonly key: SignalKey;
  readonly httpPath: string;
  readonly grpcPath: string;
  readonly request: DescMessage;
  readonly response: DescMessage;
}

/**
 * The traces, metrics and logs exports the local OTLP receiver serves, with the standard collector
 * paths and message schemas of each.
 * @hime5 workers-otel.protocol.endpoints
 */
export const ENDPOINTS: readonly Endpoint[] = [
  {
    key: "traces",
    httpPath: "/v1/traces",
    grpcPath: "/opentelemetry.proto.collector.trace.v1.TraceService/Export",
    request: ExportTraceServiceRequestSchema,
    response: ExportTraceServiceResponseSchema,
  },
  {
    key: "metrics",
    httpPath: "/v1/metrics",
    grpcPath: "/opentelemetry.proto.collector.metrics.v1.MetricsService/Export",
    request: ExportMetricsServiceRequestSchema,
    response: ExportMetricsServiceResponseSchema,
  },
  {
    key: "logs",
    httpPath: "/v1/logs",
    grpcPath: "/opentelemetry.proto.collector.logs.v1.LogsService/Export",
    request: ExportLogsServiceRequestSchema,
    response: ExportLogsServiceResponseSchema,
  },
];

/** Wraps any decoding failure as the error an export with an unreadable body raises. */
const malformed = (cause: unknown): MalformedExport =>
  MalformedExport.make({ message: String(cause) });

/** Parses the text of an OTLP/JSON body into plain JSON before protobuf reads it. */
const decodeJsonText = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.MutableJson));

/** Runs a protobuf read and turns a thrown exception into a malformed-export failure. */
const parse = (read: () => Message): Effect.Effect<Message, MalformedExport> =>
  Effect.try({ try: read, catch: malformed });

/** Reads a binary protobuf export body into the request message of its signal. */
export const fromProtobuf =
  (endpoint: Endpoint) =>
  (body: Uint8Array): Effect.Effect<Message, MalformedExport> =>
    parse(() => fromBinary(endpoint.request, body));

/**
 * Reads an OTLP/JSON export body, converting hex trace and span ids to base64 and ignoring unknown
 * fields, into the request message of its signal.
 */
export const fromOtlpJson =
  (endpoint: Endpoint) =>
  (body: Uint8Array): Effect.Effect<Message, MalformedExport> =>
    decodeJsonText(new TextDecoder().decode(body)).pipe(
      Effect.mapError(malformed),
      Effect.flatMap((json) =>
        parse(() =>
          fromJson(endpoint.request, hexIdsToBase64(json), { ignoreUnknownFields: true }),
        ),
      ),
    );

/**
 * Turns a received export message into normalized JSON so tests can compare it regardless of wire
 * format.
 */
export const normalized =
  (endpoint: Endpoint) =>
  (message: Message): Effect.Effect<JsonValue, MalformedExport> =>
    Effect.try({ try: () => normalize(toJson(endpoint.request, message)), catch: malformed });

/** Serializes a request message back to binary protobuf for forwarding. */
export const encoded =
  (endpoint: Endpoint) =>
  (message: Message): Uint8Array =>
    toBinary(endpoint.request, message);

/** Decompresses a gzip-encoded request body with the platform DecompressionStream. */
const gunzip = (body: Uint8Array): Effect.Effect<Uint8Array, MalformedExport> =>
  Effect.tryPromise({
    try: () =>
      new Response(
        new Blob([Uint8Array.from(body)]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).bytes(),
    catch: malformed,
  });

/**
 * Decompresses the body only when the request declared gzip content encoding, passing it through
 * otherwise.
 */
export const gunzipWhen =
  (compressed: boolean) =>
  (body: Uint8Array): Effect.Effect<Uint8Array, MalformedExport> =>
    Option.match(
      Option.liftPredicate(body, () => compressed),
      {
        onSome: gunzip,
        onNone: () => Effect.succeed(body),
      },
    );

/**
 * What the receiver does with each decoded export of a signal, such as keeping it or forwarding it.
 */
export type Store = (
  endpoint: Endpoint,
) => (message: Message) => Effect.Effect<void, MalformedExport | ForwardFailed>;

/**
 * Local IPv4 address the receiver listens on and advertises in its origin.
 * @hime5 workers-otel.protocol.loopback
 */
export const LOOPBACK = "127.0.0.1";

/**
 * Builds the http origin of a listening server from its bound address, or an empty string when it
 * has no port.
 */
export const originOf = (address: object): string =>
  Option.match(Option.liftPredicate(address, Predicate.hasProperty("port")), {
    onSome: ({ port }) => `http://${LOOPBACK}:${String(port)}`,
    onNone: () => "",
  });

/** Encodes the empty success reply an exporter expects after a signal export. */
export const emptyResponse = (endpoint: Endpoint): Uint8Array =>
  toBinary(endpoint.response, create(endpoint.response));

import { Array as Arr, Effect, Schema, String as Str, pipe } from "effect";

import { normalizeOtlpJson } from "#/normalize.ts";
import { decodeLogs, decodeMetrics, decodeSpans } from "#/telemetry/index.ts";
import type { ReceivedLogRecord, ReceivedMetric, ReceivedSpan } from "#/telemetry/index.ts";

export type { ReceivedLogRecord, ReceivedMetric, ReceivedSpan } from "#/telemetry/index.ts";

/** Parses one line of a collector file into untyped JSON before it is normalized. */
const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.MutableJson));

/** Splits a collector file into its non-blank lines, each holding one OTLP JSON export. */
const linesOf = (text: string): readonly string[] =>
  pipe(
    text,
    Str.split("\n"),
    Arr.filter((line) => Str.isNonEmpty(Str.trim(line))),
  );

/**
 * Builds a reader that decodes every exported line of a collector file and joins the records into
 * one list.
 */
const readWith =
  <Item>(decode: (normalized: unknown) => Effect.Effect<readonly Item[], Schema.SchemaError>) =>
  (text: string): Effect.Effect<readonly Item[], Schema.SchemaError> =>
    Effect.forEach(
      linesOf(text),
      (line) => decodeJson(line).pipe(Effect.map(normalizeOtlpJson), Effect.flatMap(decode)),
      { concurrency: 1 },
    ).pipe(Effect.map(Arr.flatten));

/** Reads all spans the OTLP collector wrote to a file during a test run. */
export const spansInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedSpan[], Schema.SchemaError> = readWith(decodeSpans);

/** Reads all log records the OTLP collector wrote to a file during a test run. */
export const logsInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedLogRecord[], Schema.SchemaError> = readWith(decodeLogs);

/** Reads all metrics the OTLP collector wrote to a file during a test run. */
export const metricsInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedMetric[], Schema.SchemaError> = readWith(decodeMetrics);

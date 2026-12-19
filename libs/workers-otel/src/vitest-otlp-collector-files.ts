import { Array as Arr, Effect, Schema, String as Str, pipe } from "effect";

import { normalizeOtlpJson } from "#/normalize.ts";
import { decodeLogs, decodeMetrics, decodeProfiles, decodeSpans } from "#/telemetry/index.ts";
import type {
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedProfileSample,
  ReceivedSpan,
} from "#/telemetry/index.ts";

export type {
  ProfileFrame,
  ReceivedLogRecord,
  ReceivedMetric,
  ReceivedProfileSample,
  ReceivedSpan,
} from "#/telemetry/index.ts";

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.MutableJson));

const linesOf = (text: string): readonly string[] =>
  pipe(
    text,
    Str.split("\n"),
    Arr.filter((line) => Str.isNonEmpty(Str.trim(line))),
  );

const readWith =
  <Item>(
    decode: (json: Schema.MutableJson) => Effect.Effect<readonly Item[], Schema.SchemaError>,
  ) =>
  (text: string): Effect.Effect<readonly Item[], Schema.SchemaError> =>
    Effect.forEach(linesOf(text), (line) => decodeJson(line).pipe(Effect.flatMap(decode)), {
      concurrency: 1,
    }).pipe(Effect.map(Arr.flatten));

const normalized =
  <Item>(decode: (json: unknown) => Effect.Effect<readonly Item[], Schema.SchemaError>) =>
  (json: Schema.MutableJson): Effect.Effect<readonly Item[], Schema.SchemaError> =>
    decode(normalizeOtlpJson(json));

export const spansInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedSpan[], Schema.SchemaError> = readWith(normalized(decodeSpans));

export const logsInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedLogRecord[], Schema.SchemaError> = readWith(
  normalized(decodeLogs),
);

export const metricsInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedMetric[], Schema.SchemaError> = readWith(
  normalized(decodeMetrics),
);

export const profilesInFile: (
  text: string,
) => Effect.Effect<readonly ReceivedProfileSample[], Schema.SchemaError> = readWith(decodeProfiles);

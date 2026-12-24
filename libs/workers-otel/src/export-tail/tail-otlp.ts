import { create } from "@bufbuild/protobuf";
import type { MessageInitShape } from "@bufbuild/protobuf";
import type { TailStream } from "@cloudflare/workers-types/index.ts";
import { Array, Match, Option, Predicate, Record, Result, pipe } from "effect";
import { Hex } from "effect/encoding";

import type {
  ExportLogsServiceRequest,
  ExportTraceServiceRequest,
  AnyValueSchema,
  KeyValueSchema,
  LogRecordSchema,
  SpanSchema,
  Span_LinkSchema,
} from "#/otlp-proto/index.ts";
import {
  ExportLogsServiceRequestSchema,
  ExportTraceServiceRequestSchema,
} from "#/otlp-proto/index.ts";

import type { Draft, Invocation, LogDraft } from "./tail-events.ts";

type AnyValueInit = MessageInitShape<typeof AnyValueSchema>;

type KeyValueInit = MessageInitShape<typeof KeyValueSchema>;

/** @hime5 workers-otel.tail-otlp.attribute */
type Attribute = TailStream.Attribute;

/** @hime5 workers-otel.tail-otlp.scalar */
type Scalar = string | boolean | number | bigint;

/** @hime5 workers-otel.tail-otlp.int64-bits */
const INT64_BITS = 64;

/** @hime5 workers-otel.tail-otlp.scope-name */
const SCOPE_NAME = "cloudflare-workers";

const stringValue = (value: string): AnyValueInit => ({ value: { case: "stringValue", value } });

const boolValue = (value: boolean): AnyValueInit => ({ value: { case: "boolValue", value } });

const intValue = (value: bigint): AnyValueInit => ({ value: { case: "intValue", value } });

const doubleValue = (value: number): AnyValueInit => ({ value: { case: "doubleValue", value } });

const isInt64 = (value: bigint): boolean => BigInt.asIntN(INT64_BITS, value) === value;

const numberValue = (value: number): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(
      (whole: number) => Number.isInteger(whole) && isInt64(BigInt(whole)),
      (whole) => intValue(BigInt(whole)),
    ),
    Match.orElse(doubleValue),
  );

const bigintValue = (value: bigint): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(isInt64, intValue),
    Match.orElse((huge) => stringValue(String(huge))),
  );

const scalarValue = (value: Scalar): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, stringValue),
    Match.when(Predicate.isBoolean, boolValue),
    Match.when(Predicate.isBigInt, bigintValue),
    Match.orElse(numberValue),
  );

const elementValue = (value: Scalar | null): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(Predicate.isNull, (): AnyValueInit => ({})),
    Match.orElse(scalarValue),
  );

const arrayValue = (values: readonly (Scalar | null)[]): AnyValueInit => ({
  value: { case: "arrayValue", value: { values: pipe(values, Array.map(elementValue)) } },
});

const anyValue = (attribute: Attribute): AnyValueInit =>
  Match.value(attribute.value).pipe(
    Match.when(Predicate.isString, stringValue),
    Match.when(Predicate.isBoolean, boolValue),
    Match.when(Predicate.isBigInt, bigintValue),
    Match.when(Predicate.isNumber, numberValue),
    Match.orElse(arrayValue),
  );

const keyValue = (attribute: Attribute): KeyValueInit => ({
  key: attribute.name,
  value: anyValue(attribute),
});

const idBytes = (hex: string): Uint8Array =>
  Result.getOrElse(Hex.decode(hex), () => new Uint8Array());

const linkInit = (link: TailStream.SpanLink): MessageInitShape<typeof Span_LinkSchema> => ({
  traceId: idBytes(link.context.traceId),
  spanId: idBytes(link.context.spanId),
  flags: link.context.traceFlags,
  attributes: pipe(link.attributes, Array.map(keyValue)),
  droppedAttributesCount: link.droppedAttributesCount,
});

const spanInit =
  (traceId: string) =>
  (draft: Draft): MessageInitShape<typeof SpanSchema> => ({
    traceId: idBytes(traceId),
    spanId: idBytes(draft.spanId),
    parentSpanId: idBytes(draft.parentSpanId),
    name: draft.name,
    kind: draft.kind,
    startTimeUnixNano: draft.start,
    endTimeUnixNano: Option.getOrElse(draft.end, () => draft.start),
    attributes: pipe(draft.attributes, Array.map(keyValue)),
    links: pipe(draft.links, Array.map(linkInit)),
    status: { code: draft.status },
  });

const logInit =
  (traceId: string) =>
  (log: LogDraft): MessageInitShape<typeof LogRecordSchema> => ({
    timeUnixNano: log.time,
    severityNumber: log.severity,
    severityText: log.level,
    body: stringValue(log.body),
    traceId: idBytes(traceId),
    spanId: idBytes(log.spanId),
  });

const resourceOf = (invocation: Invocation): KeyValueInit[] => [
  keyValue({ name: "service.name", value: invocation.serviceName }),
];

export const tracesOf = (invocation: Invocation): ExportTraceServiceRequest => {
  const spans = pipe(Record.values(invocation.spans), Array.map(spanInit(invocation.traceId)));
  return create(ExportTraceServiceRequestSchema, {
    resourceSpans: [
      {
        resource: { attributes: resourceOf(invocation) },
        scopeSpans: [{ scope: { name: SCOPE_NAME }, spans }],
      },
    ],
  });
};

export const logsOf = (invocation: Invocation): ExportLogsServiceRequest => {
  const logRecords = pipe(invocation.logs, Array.map(logInit(invocation.traceId)));
  return create(ExportLogsServiceRequestSchema, {
    resourceLogs: [
      {
        resource: { attributes: resourceOf(invocation) },
        scopeLogs: [{ scope: { name: SCOPE_NAME }, logRecords }],
      },
    ],
  });
};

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

/** Plain-object form of an OTLP attribute value, built before protobuf creates the message. */
type AnyValueInit = MessageInitShape<typeof AnyValueSchema>;

/** Plain-object form of an OTLP named attribute, pairing a key with its value. */
type KeyValueInit = MessageInitShape<typeof KeyValueSchema>;

/** A named attribute as the Cloudflare tail stream reports it on spans and links. */
type Attribute = TailStream.Attribute;

/** Single primitive a tail attribute may hold, before it is wrapped in its OTLP variant. */
type Scalar = string | boolean | number | bigint;

/**
 * Instrumentation scope that every exported span and log record is attributed to, naming Cloudflare
 * Workers as their source.
 * @hime5 workers-otel.tail-otlp.scope-name
 */
const SCOPE_NAME = "cloudflare-workers";

/** Wraps text in the OTLP value variant for strings. */
const stringValue = (value: string): AnyValueInit => ({ value: { case: "stringValue", value } });

/** Wraps a flag in the OTLP value variant for booleans. */
const boolValue = (value: boolean): AnyValueInit => ({ value: { case: "boolValue", value } });

/** Wraps a 64-bit whole number in the OTLP value variant for integers. */
const intValue = (value: bigint): AnyValueInit => ({ value: { case: "intValue", value } });

/** Wraps a floating-point number in the OTLP value variant for doubles. */
const doubleValue = (value: number): AnyValueInit => ({ value: { case: "doubleValue", value } });

/** Sends whole JavaScript numbers as OTLP integers and fractional ones as doubles. */
const numberValue = (value: number): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(
      (whole: number) => Number.isInteger(whole),
      (whole) => intValue(BigInt(whole)),
    ),
    Match.orElse(doubleValue),
  );

/** Picks the OTLP value variant that matches a primitive's runtime kind. */
const scalarValue = (value: Scalar): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, stringValue),
    Match.when(Predicate.isBoolean, boolValue),
    Match.when(Predicate.isBigInt, intValue),
    Match.orElse(numberValue),
  );

/** Converts one array element to an OTLP value, leaving a null element empty. */
const elementValue = (value: Scalar | null): AnyValueInit =>
  Match.value(value).pipe(
    Match.when(Predicate.isNull, (): AnyValueInit => ({})),
    Match.orElse(scalarValue),
  );

/** Converts a list of primitives into an OTLP array value element by element. */
const arrayValue = (values: readonly (Scalar | null)[]): AnyValueInit => ({
  value: { case: "arrayValue", value: { values: pipe(values, Array.map(elementValue)) } },
});

/** Converts the value of a tail attribute, primitive or list, into its OTLP form. */
const anyValue = (attribute: Attribute): AnyValueInit =>
  Match.value(attribute.value).pipe(
    Match.when(Predicate.isString, stringValue),
    Match.when(Predicate.isBoolean, boolValue),
    Match.when(Predicate.isBigInt, intValue),
    Match.when(Predicate.isNumber, numberValue),
    Match.orElse(arrayValue),
  );

/** Turns a tail attribute into the OTLP pair of its name and converted value. */
const keyValue = (attribute: Attribute): KeyValueInit => ({
  key: attribute.name,
  value: anyValue(attribute),
});

/** Decodes a hex trace or span id into raw bytes, giving empty bytes when the hex is malformed. */
const idBytes = (hex: string): Uint8Array =>
  Result.getOrElse(Hex.decode(hex), () => new Uint8Array());

/** Builds the OTLP span link for a tail stream link, carrying its trace context and attributes. */
const linkInit = (link: TailStream.SpanLink): MessageInitShape<typeof Span_LinkSchema> => ({
  traceId: idBytes(link.context.traceId),
  spanId: idBytes(link.context.spanId),
  flags: link.context.traceFlags,
  attributes: pipe(link.attributes, Array.map(keyValue)),
  droppedAttributesCount: link.droppedAttributesCount,
});

/**
 * Builds the OTLP span for a drafted span within the invocation's trace, closing an unfinished span
 * at its start time.
 */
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

/** Builds the OTLP log record for a drafted log line, tied to its trace and span. */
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

/**
 * Resource attributes shared by everything one invocation exports, naming the Worker as the
 * service.
 */
const resourceOf = (invocation: Invocation): KeyValueInit[] => [
  keyValue({ name: "service.name", value: invocation.serviceName }),
];

/** Builds the OTLP trace export request holding every span of one Worker invocation. */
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

/** Builds the OTLP log export request holding every log line of one Worker invocation. */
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

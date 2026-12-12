import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

import {
  NANOS_PER_MILLI,
  TRACE_VERIFY_HEADER,
  extractRequestUrl,
  extractVerifyMarker,
  firstSome,
  headerLookup,
  nonEmpty,
  optionalProp,
} from "./attributes.ts";
import { OtelEvent, OtelSource, StatusObject } from "./otel-schema.ts";
import type {
  ParsedEvent,
  ParsedFields,
  ParsedMetadata,
  ParsedSource,
  ParsedWorkers,
  ParsedWorkersRequest,
} from "./otel-schema.ts";
import { wideEventSpansOf } from "./wide-event.ts";

export {
  MARKER,
  NANOS_PER_MILLI,
  TRACE_VERIFY_HEADER,
  extractRequestUrl,
  extractVerifyMarker,
  isNonEmptyString,
  markedAt,
  verifyMarkerAt,
} from "./attributes.ts";

/** @hime5 workers-tracing.decode.received-span */
export interface ReceivedSpan {
  readonly service?: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly spanName: string;
  readonly startTimeUnixNano?: bigint;
  readonly endTimeUnixNano?: bigint;
  readonly durationMs?: number;
  readonly status?: string;
  readonly attributes?: unknown;
  readonly verifyMarker?: string;
  readonly requestUrl?: string;
}

/** @hime5 workers-tracing.decode.raw-parts */
interface RawParts {
  readonly event: ParsedEvent;
  readonly metadata: Option.Option<ParsedMetadata>;
  readonly workers: Option.Option<ParsedWorkers>;
  readonly source: Option.Option<ParsedSource>;
  readonly annotations: Option.Option<ParsedFields>;
}

/** @hime5 workers-tracing.decode.span-identity */
interface SpanIdentity {
  readonly traceId: string;
  readonly spanId: string;
  readonly spanName: string;
}

/** @hime5 workers-tracing.decode.span-timing */
interface SpanTiming {
  readonly startTimeUnixNano: Option.Option<bigint>;
  readonly endTimeUnixNano: Option.Option<bigint>;
  readonly durationMs: Option.Option<number>;
}

/** @hime5 workers-tracing.decode.span-meta */
interface SpanMeta {
  readonly service: Option.Option<string>;
  readonly parentSpanId: Option.Option<string>;
  readonly status: Option.Option<string>;
  readonly attributes: Option.Option<unknown>;
  readonly verifyMarker: Option.Option<string>;
  readonly requestUrl: Option.Option<string>;
}

const decodeOtelEvent = Schema.decodeUnknownOption(OtelEvent);
const decodeOtelSource = Schema.decodeUnknownOption(OtelSource);
const decodeStatusObject = Schema.decodeUnknownOption(StatusObject);

const pickString = <Item>(
  item: Option.Option<Item>,
  get: (value: Item) => string | undefined,
): Option.Option<string> => pipe(item, Option.flatMapNullishOr(get), nonEmpty);

const pickField = <Item, Value>(
  item: Option.Option<Item>,
  get: (value: Item) => Value | undefined,
): Option.Option<Value> => pipe(item, Option.flatMapNullishOr(get));

const parseBigInt = Option.liftThrowable(BigInt);

const unixNanoFromNano = (value: Option.Option<string | number>): Option.Option<bigint> =>
  pipe(
    value,
    Option.flatMap((raw) => {
      if (typeof raw === "number") {
        if (Number.isInteger(raw)) {
          return parseBigInt(raw);
        }
        return Option.none();
      }
      if (Str.isNonEmpty(raw)) {
        return parseBigInt(raw);
      }
      return Option.none();
    }),
  );

const unixNanoFromMillis = (value: Option.Option<string | number>): Option.Option<bigint> =>
  pipe(
    value,
    Option.flatMap((raw) => {
      if (typeof raw === "number") {
        if (Number.isFinite(raw)) {
          return Option.some(BigInt(Math.trunc(raw)) * NANOS_PER_MILLI);
        }
        return Option.none();
      }
      const parsed = Date.parse(raw);
      if (Str.isNonEmpty(raw) && Number.isFinite(parsed)) {
        return Option.some(BigInt(Math.trunc(parsed)) * NANOS_PER_MILLI);
      }
      return Option.none();
    }),
  );

const statusFrom = (value: Option.Option<unknown>): Option.Option<string> =>
  pipe(
    value,
    Option.flatMap((raw) => {
      if (typeof raw === "string") {
        return nonEmpty(Option.some(raw));
      }
      if (typeof raw === "number" && Number.isFinite(raw)) {
        return Option.some(String(raw));
      }
      return pipe(
        decodeStatusObject(raw),
        Option.map(({ code }) => String(code)),
      );
    }),
  );

const workersRequestOf = (parts: RawParts): Option.Option<ParsedWorkersRequest> =>
  pipe(
    parts.workers,
    Option.flatMapNullishOr((workers) => workers.event),
    Option.flatMapNullishOr((event) => event.request),
  );

const timingOf = (parts: RawParts): SpanTiming => {
  const eventOpt = Option.some(parts.event);
  return {
    startTimeUnixNano: firstSome([
      unixNanoFromNano(pickField(parts.source, (item) => item.startTimeUnixNano)),
      unixNanoFromNano(pickField(parts.annotations, (item) => item.startTimeUnixNano)),
      unixNanoFromNano(pickField(eventOpt, (item) => item.startTimeUnixNano)),
      unixNanoFromMillis(pickField(parts.metadata, (item) => item.startTime)),
      unixNanoFromMillis(pickField(parts.source, (item) => item.startTime)),
      unixNanoFromMillis(pickField(parts.annotations, (item) => item.startTime)),
      unixNanoFromMillis(pickField(eventOpt, (item) => item.startTime)),
      unixNanoFromMillis(pickField(eventOpt, (item) => item.timestamp)),
    ]),
    endTimeUnixNano: firstSome([
      unixNanoFromNano(pickField(parts.source, (item) => item.endTimeUnixNano)),
      unixNanoFromNano(pickField(parts.annotations, (item) => item.endTimeUnixNano)),
      unixNanoFromNano(pickField(eventOpt, (item) => item.endTimeUnixNano)),
      unixNanoFromMillis(pickField(parts.metadata, (item) => item.endTime)),
      unixNanoFromMillis(pickField(parts.source, (item) => item.endTime)),
      unixNanoFromMillis(pickField(parts.annotations, (item) => item.endTime)),
      unixNanoFromMillis(pickField(eventOpt, (item) => item.endTime)),
    ]),
    durationMs: firstSome([
      pickField(parts.source, (item) => item.durationMs),
      pickField(parts.source, (item) => item.duration),
      pickField(parts.annotations, (item) => item.durationMs),
      pickField(parts.annotations, (item) => item.duration),
      pickField(parts.metadata, (item) => item.duration),
      pickField(eventOpt, (item) => item.durationMs),
      pickField(eventOpt, (item) => item.duration),
      pickField(parts.workers, (item) => item.wallTimeMs),
    ]),
  };
};

const metadataOf = (parts: RawParts): SpanMeta => {
  const eventOpt = Option.some(parts.event);
  const attributes = firstSome([
    pickField(parts.source, (item) => item.attributes),
    pickField(parts.annotations, (item) => item.attributes),
    pickField(eventOpt, (item) => item.attributes),
  ]);
  const workersReq = workersRequestOf(parts);
  const workersHeader = pipe(
    pickField(workersReq, (req) => req.headers),
    Option.flatMap((headers) => headerLookup(headers, TRACE_VERIFY_HEADER)),
  );
  return {
    service: firstSome([
      pickString(parts.metadata, (item) => item.service),
      pickString(parts.source, (item) => item.service),
      pickString(parts.annotations, (item) => item.service),
      pickString(parts.workers, (item) => item.scriptName),
      pickString(eventOpt, (item) => item.service),
    ]),
    parentSpanId: firstSome([
      pickString(parts.metadata, (item) => item.parentSpanId),
      pickString(parts.source, (item) => item.parentSpanId),
      pickString(parts.annotations, (item) => item.parentSpanId),
      pickString(eventOpt, (item) => item.parentSpanId),
    ]),
    status: firstSome([
      statusFrom(pickField(parts.source, (item) => item.status)),
      statusFrom(pickField(parts.annotations, (item) => item.status)),
      statusFrom(pickField(parts.metadata, (item) => item.status)),
      statusFrom(pickField(eventOpt, (item) => item.status)),
      pickString(parts.workers, (item) => item.outcome),
    ]),
    attributes,
    verifyMarker: firstSome([
      pickString(parts.source, (item) => item.verifyMarker),
      pickString(parts.annotations, (item) => item.verifyMarker),
      pickString(eventOpt, (item) => item.verifyMarker),
      pipe(attributes, Option.flatMap(extractVerifyMarker)),
      workersHeader,
    ]),
    requestUrl: firstSome([
      pipe(attributes, Option.flatMap(extractRequestUrl)),
      pickString(workersReq, (req) => req.url),
    ]),
  };
};

const decodeParts = (event: ParsedEvent): RawParts => {
  const source = decodeOtelSource(event.source);
  return {
    event,
    metadata: Option.fromUndefinedOr(event.$metadata),
    workers: Option.fromUndefinedOr(event.$workers),
    source,
    annotations: pickField(source, (item) => item.annotations),
  };
};

const identityOf = (parts: RawParts): Option.Option<SpanIdentity> => {
  const eventOpt = Option.some(parts.event);
  return Option.all({
    traceId: firstSome([
      pickString(parts.metadata, (item) => item.traceId),
      pickString(parts.source, (item) => item.traceId),
      pickString(parts.annotations, (item) => item.traceId),
      pickString(eventOpt, (item) => item.traceId),
    ]),
    spanId: firstSome([
      pickString(parts.metadata, (item) => item.spanId),
      pickString(parts.source, (item) => item.spanId),
      pickString(parts.annotations, (item) => item.spanId),
      pickString(eventOpt, (item) => item.spanId),
    ]),
    spanName: firstSome([
      pickString(parts.source, (item) => item.spanName),
      pickString(parts.source, (item) => item.name),
      pickString(parts.annotations, (item) => item.spanName),
      pickString(parts.annotations, (item) => item.name),
      pickString(eventOpt, (item) => item.spanName),
      pickString(eventOpt, (item) => item.name),
      pickString(parts.metadata, (item) => item.message),
    ]),
  });
};

const assembleSpan = (identity: SpanIdentity, parts: RawParts): ReceivedSpan => {
  const timing = timingOf(parts);
  const meta = metadataOf(parts);
  return {
    ...identity,
    ...optionalProp("service", meta.service),
    ...optionalProp("parentSpanId", meta.parentSpanId),
    ...optionalProp("startTimeUnixNano", timing.startTimeUnixNano),
    ...optionalProp("endTimeUnixNano", timing.endTimeUnixNano),
    ...optionalProp("durationMs", timing.durationMs),
    ...optionalProp("status", meta.status),
    ...optionalProp("attributes", meta.attributes),
    ...optionalProp("verifyMarker", meta.verifyMarker),
    ...optionalProp("requestUrl", meta.requestUrl),
  };
};

export const spanOf = (event: unknown): Option.Option<ReceivedSpan> =>
  pipe(
    decodeOtelEvent(event),
    Option.flatMap((decoded) => {
      const parts = decodeParts(decoded);
      return pipe(
        identityOf(parts),
        Option.map((identity) => assembleSpan(identity, parts)),
      );
    }),
  );

export const spansOf = (event: unknown): readonly ReceivedSpan[] => {
  const wide = wideEventSpansOf(event);
  if (Arr.isReadonlyArrayNonEmpty(wide)) {
    return wide;
  }
  return Option.toArray(spanOf(event));
};

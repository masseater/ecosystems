import { Array as Arr, Effect, Option, Schema, String as Str, pipe } from "effect";

import { NANOS_PER_MILLI, optionalProp } from "./attributes.ts";
import type { ReceivedSpan } from "./otel-schema.ts";

/** @hime5 workers-tracing.wide-event.wide-child-span */
const WideChildSpan = Schema.Struct({
  name: Schema.String,
  durationMs: Schema.optional(Schema.Finite),
  status: Schema.optional(Schema.String),
  attributes: Schema.optional(Schema.Unknown),
});

/** @hime5 workers-tracing.wide-event.no-child-spans */
const NO_CHILD_SPANS = Effect.succeed([]);

/** @hime5 workers-tracing.wide-event.wide-payload */
const WidePayload = Schema.Struct({
  event: Schema.Literal("wide_event"),
  service: Schema.optional(Schema.String),
  route: Schema.optional(Schema.String),
  method: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Finite),
  streamMs: Schema.optional(Schema.Finite),
  hasError: Schema.optional(Schema.Boolean),
  verifyMarker: Schema.optional(Schema.String),
  traceId: Schema.optional(Schema.String),
  timestampMs: Schema.optional(Schema.Finite),
  spans: Schema.Array(WideChildSpan).pipe(Schema.withDecodingDefaultKey(NO_CHILD_SPANS)),
  attributes: Schema.optional(Schema.Unknown),
});

/** @hime5 workers-tracing.wide-event.envelope-source */
const EnvelopeSource = Schema.Struct({
  annotations: Schema.optional(Schema.Unknown),
});

/** @hime5 workers-tracing.wide-event.envelope-meta */
const EnvelopeMetadata = Schema.Struct({
  id: Schema.optional(Schema.String),
  service: Schema.optional(Schema.String),
  traceId: Schema.optional(Schema.String),
});

/** @hime5 workers-tracing.wide-event.envelope */
const WideEnvelope = Schema.Struct({
  $metadata: Schema.optional(EnvelopeMetadata),
  source: Schema.optional(Schema.Unknown),
});

const decodeWidePayload = Schema.decodeUnknownOption(WidePayload);
const decodeEnvelope = Schema.decodeUnknownOption(WideEnvelope);
const decodeSource = Schema.decodeUnknownOption(EnvelopeSource);

const nonEmpty = (value: string | undefined): Option.Option<string> =>
  Option.filter(Option.fromUndefinedOr(value), Str.isNonEmpty);

const extractWidePayload = (raw: unknown): Option.Option<typeof WidePayload.Type> => {
  const direct = decodeWidePayload(raw);
  if (Option.isSome(direct)) {
    return direct;
  }
  return pipe(
    decodeEnvelope(raw),
    Option.flatMap((env) => Option.fromUndefinedOr(env.source)),
    Option.flatMap((source) =>
      Option.orElse(decodeWidePayload(source), () =>
        pipe(
          decodeSource(source),
          Option.flatMap((parsed) => Option.fromUndefinedOr(parsed.annotations)),
          Option.flatMap(decodeWidePayload),
        ),
      ),
    ),
  );
};

const rootNameOf = (payload: typeof WidePayload.Type): string => {
  const method = nonEmpty(payload.method);
  const route = nonEmpty(payload.route);
  if (Option.isSome(method) && Option.isSome(route)) {
    return `${method.value} ${route.value}`;
  }
  return Option.getOrElse(route, () => "wide_event");
};

const rootStatusOf = (hasError: boolean | undefined): string => {
  if (hasError === true) {
    return "error";
  }
  return "ok";
};

const resolveTraceId = (
  payload: typeof WidePayload.Type,
  metaTraceId: Option.Option<string>,
): string =>
  nonEmpty(payload.traceId).pipe(
    Option.orElse(() => metaTraceId),
    Option.orElse(() => nonEmpty(payload.verifyMarker)),
    Option.getOrElse(() => "wide_event"),
  );

/** @hime5 workers-tracing.wide-event.child-context */
interface WideSpanContext {
  readonly traceId: string;
  readonly rootSpanId: string;
  readonly service: Option.Option<string>;
  readonly startNano: Option.Option<bigint>;
}

const toChildReceivedSpan =
  ({ traceId, rootSpanId, service, startNano }: WideSpanContext) =>
  (child: typeof WideChildSpan.Type, index: number): ReceivedSpan => ({
    traceId,
    spanId: `${rootSpanId}:${String(index)}`,
    parentSpanId: rootSpanId,
    spanName: child.name,
    ...optionalProp("service", service),
    ...optionalProp("startTimeUnixNano", startNano),
    ...optionalProp("durationMs", Option.fromUndefinedOr(child.durationMs)),
    ...optionalProp("status", nonEmpty(child.status)),
    ...optionalProp("attributes", Option.fromUndefinedOr(child.attributes)),
  });

/** @hime5 workers-tracing.wide-event.no-time */
const NO_TIME = 0;

const eventIdOf = (
  { service, route, method, timestampMs }: typeof WidePayload.Type,
  metaId: Option.Option<string>,
): string =>
  Option.getOrElse(metaId, () =>
    Arr.join([service ?? "", method ?? "", route ?? "", String(timestampMs)], ":"),
  );

const startOf = ({
  timestampMs,
  durationMs = NO_TIME,
  streamMs = NO_TIME,
}: typeof WidePayload.Type): Option.Option<bigint> =>
  pipe(
    Option.fromUndefinedOr(timestampMs),
    Option.map((ended) => BigInt(Math.trunc(ended - durationMs - streamMs)) * NANOS_PER_MILLI),
  );

const buildWideContext = (raw: unknown, payload: typeof WidePayload.Type): WideSpanContext => {
  const meta = pipe(
    decodeEnvelope(raw),
    Option.flatMap((env) => Option.fromUndefinedOr(env.$metadata)),
  );
  const metaService = pipe(
    meta,
    Option.flatMap((item) => nonEmpty(item.service)),
  );
  const metaId = pipe(
    meta,
    Option.flatMap((item) => nonEmpty(item.id)),
  );
  const metaTraceId = pipe(
    meta,
    Option.flatMap((item) => nonEmpty(item.traceId)),
  );
  const traceId = resolveTraceId(payload, metaTraceId);
  return {
    traceId,
    rootSpanId: `${traceId}:wide:${eventIdOf(payload, metaId)}`,
    service: nonEmpty(payload.service).pipe(Option.orElse(() => metaService)),
    startNano: startOf(payload),
  };
};

export const wideEventSpansOf = (raw: unknown): readonly ReceivedSpan[] => {
  const payloadOpt = extractWidePayload(raw);
  if (Option.isNone(payloadOpt)) {
    return [];
  }
  const payload = payloadOpt.value;
  const ctx = buildWideContext(raw, payload);
  const rootSpan: ReceivedSpan = {
    traceId: ctx.traceId,
    spanId: ctx.rootSpanId,
    spanName: rootNameOf(payload),
    ...optionalProp("service", ctx.service),
    ...optionalProp("startTimeUnixNano", ctx.startNano),
    ...optionalProp("durationMs", Option.fromUndefinedOr(payload.durationMs)),
    status: rootStatusOf(payload.hasError),
    ...optionalProp("verifyMarker", nonEmpty(payload.verifyMarker)),
    ...optionalProp("attributes", Option.fromUndefinedOr(payload.attributes)),
  };
  return [rootSpan, ...pipe(payload.spans, Arr.map(toChildReceivedSpan(ctx)))];
};

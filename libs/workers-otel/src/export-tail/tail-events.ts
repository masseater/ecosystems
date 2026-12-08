import type { TailStream } from "@cloudflare/workers-types/index.ts";
import { Array, Match, Option, Predicate, Record, Schema, pipe } from "effect";

import { SeverityNumber, Span_SpanKind, Status_StatusCode } from "#/otlp-proto/index.ts";

/** One event of a Worker invocation as the tail stream delivers it. */
export type TailEvent = TailStream.TailEvent<TailStream.EventType>;

/** A key and value the tail stream attaches to a span. */
type Attribute = TailStream.Attribute;

/** A span being assembled from tail events before it is encoded as OTLP. */
export interface Draft {
  readonly spanId: string;
  readonly parentSpanId: string;
  readonly name: string;
  readonly kind: Span_SpanKind;
  readonly start: bigint;
  readonly end: Option.Option<bigint>;
  readonly attributes: readonly TailStream.Attribute[];
  readonly links: readonly TailStream.SpanLink[];
  readonly status: Status_StatusCode;
}

/** A console log of the invocation, kept with its span until it is encoded as OTLP. */
export interface LogDraft {
  readonly spanId: string;
  readonly time: bigint;
  readonly severity: SeverityNumber;
  readonly level: string;
  readonly body: string;
}

/** Spans and logs gathered from the tail events of one Worker invocation. */
export interface Invocation {
  readonly traceId: string;
  readonly serviceName: string;
  readonly spans: Readonly<Record<string, Draft>>;
  readonly logs: readonly LogDraft[];
}

/**
 * Converts tail stream millisecond timestamps to OTLP nanoseconds.
 * @hime5 workers-otel.tail-events.nanos-per-milli
 */
const NANOS_PER_MILLI = 1_000_000n;

/**
 * OTLP severity of each console level.
 * @hime5 workers-otel.tail-events.severities
 */
const SEVERITIES: Readonly<Record<TailStream.Log["level"], SeverityNumber>> = {
  debug: SeverityNumber.DEBUG,
  info: SeverityNumber.INFO,
  log: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

/**
 * OTLP status code of each tail stream span status.
 * @hime5 workers-otel.tail-events.span-statuses
 */
const SPAN_STATUSES: Readonly<Record<TailStream.SpanStatusCode, Status_StatusCode>> = {
  unset: Status_StatusCode.UNSET,
  ok: Status_StatusCode.OK,
  error: Status_StatusCode.ERROR,
};

/** Converts a date to Unix nanoseconds for OTLP. */
const nanos = (date: Date): bigint => BigInt(date.getTime()) * NANOS_PER_MILLI;

/** Keeps a span's status on a successful outcome and marks it an error otherwise. */
const statusOf = (
  outcome: TailStream.EventOutcome,
  current: Status_StatusCode,
): Status_StatusCode =>
  Match.value(outcome).pipe(
    Match.when("ok", () => current),
    Match.orElse(() => Status_StatusCode.ERROR),
  );

/** Attributes of the invocation's root span, adding the method and URL of a fetch. */
const onsetAttributes = (onset: TailStream.Onset): readonly Attribute[] => [
  ...(onset.attributes ?? []),
  ...Match.value(onset.info).pipe(
    Match.when({ type: "fetch" }, (info): readonly Attribute[] => [
      { name: "http.request.method", value: info.method },
      { name: "url.full", value: info.url },
    ]),
    Match.orElse((): readonly Attribute[] => []),
  ),
];

/** Serializes a value to JSON when possible, for log parts that are not strings. */
const encodeJsonText = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** Turns one console argument into text, as JSON when it is not a string. */
const textOf = (part: unknown): string =>
  Match.value(part).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.orElse((other) =>
      pipe(
        encodeJsonText(other),
        Option.getOrElse(() => String(other)),
      ),
    ),
  );

/** Joins the console arguments of a log into one line of text. */
const logBody = (message: object | string): string =>
  Match.value(message).pipe(
    Match.when(Array.isArray, (parts: readonly unknown[]) =>
      pipe(parts, Array.map(textOf), Array.join(" ")),
    ),
    Match.orElse(textOf),
  );

/** Semantic convention attributes recording an exception's type, message and stack. */
const exceptionAttributes = (exception: TailStream.Exception): readonly Attribute[] => [
  { name: "exception.type", value: exception.name },
  { name: "exception.message", value: exception.message },
  ...pipe(
    Option.fromNullishOr(exception.stack),
    Option.match({
      onNone: (): readonly Attribute[] => [],
      onSome: (stack): readonly Attribute[] => [{ name: "exception.stacktrace", value: stack }],
    }),
  ),
];

/** Response status attribute of a fetch, when the Worker returned one. */
const returnAttributes = (info: TailStream.FetchResponseInfo | undefined): readonly Attribute[] =>
  pipe(
    Option.fromNullishOr(info),
    Option.match({
      onNone: (): readonly Attribute[] => [],
      onSome: ({ statusCode }): readonly Attribute[] => [
        { name: "http.response.status_code", value: statusCode },
      ],
    }),
  );

/** Applies a change to one span of the invocation, ignoring an unknown span. */
const updateSpan =
  (spanId: string, update: (draft: Draft) => Draft) =>
  (invocation: Invocation): Invocation => ({
    ...invocation,
    spans: Option.getOrElse(
      Record.modify(invocation.spans, spanId, update),
      () => invocation.spans,
    ),
  });

/** Records a newly opened span in the invocation. */
const addSpan =
  (draft: Draft) =>
  (invocation: Invocation): Invocation => ({
    ...invocation,
    spans: Record.set(invocation.spans, draft.spanId, draft),
  });

/** Appends attributes to a span. */
const withAttributes =
  (attributes: readonly Attribute[]) =>
  (draft: Draft): Draft => ({ ...draft, attributes: [...draft.attributes, ...attributes] });

/** Appends links to other spans to a span. */
const withLinks =
  (links: readonly TailStream.SpanLink[]) =>
  (draft: Draft): Draft => ({ ...draft, links: [...draft.links, ...links] });

/** Ends a span at a time and settles its status from the outcome. */
const closed =
  (end: bigint, outcome: TailStream.EventOutcome) =>
  (draft: Draft): Draft => ({
    ...draft,
    end: Option.some(end),
    status: statusOf(outcome, draft.status),
  });

/** Applies a rename or status change the tail stream reports for a span. */
const updated =
  (info: TailStream.SpanUpdateInfo) =>
  (draft: Draft): Draft =>
    Match.value(info).pipe(
      Match.discriminatorsExhaustive("type")({
        name: ({ name }) => ({ ...draft, name }),
        status: ({ status }) => ({ ...draft, status: SPAN_STATUSES[status.code] }),
      }),
    );

/** Identity of a span at the moment it opens. */
type Opening = Pick<Draft, "spanId" | "name" | "kind">;

/** Starts a span under the event's span with no end, attributes or links yet. */
const opened = (tail: TailEvent, opening: Opening): Draft => ({
  ...opening,
  parentSpanId: tail.spanContext.spanId ?? "",
  start: nanos(tail.timestamp),
  end: Option.none(),
  attributes: [],
  links: [],
  status: Status_StatusCode.UNSET,
});

/** Starts the invocation with its root server span from the onset event. */
const onOnset = (invocation: Invocation, tail: TailEvent, onset: TailStream.Onset): Invocation => ({
  traceId: tail.spanContext.traceId,
  serviceName: onset.scriptName ?? invocation.serviceName,
  spans: {
    [onset.spanId]: {
      ...opened(tail, { spanId: onset.spanId, name: onset.info.type, kind: Span_SpanKind.SERVER }),
      attributes: onsetAttributes(onset),
    },
  },
  logs: [],
});

/** Records a console log against the span that wrote it. */
const onLog =
  (tail: TailEvent, log: TailStream.Log) =>
  (invocation: Invocation): Invocation => ({
    ...invocation,
    logs: [
      ...invocation.logs,
      {
        spanId: tail.spanContext.spanId ?? "",
        time: nanos(tail.timestamp),
        severity: SEVERITIES[log.level],
        level: log.level,
        body: logBody(log.message),
      },
    ],
  });

/** Folds one tail event into the invocation being assembled. */
const step = (invocation: Invocation, tail: TailEvent): Invocation => {
  const own = tail.spanContext.spanId ?? "";
  const end = nanos(tail.timestamp);
  return Match.value(tail.event).pipe(
    Match.discriminatorsExhaustive("type")({
      onset: (onset) => onOnset(invocation, tail, onset),
      spanOpen: (open) =>
        addSpan(opened(tail, { spanId: open.spanId, name: open.name, kind: Span_SpanKind.CLIENT }))(
          invocation,
        ),
      attributes: ({ info }) => updateSpan(own, withAttributes(info))(invocation),
      spanClose: ({ outcome }) => updateSpan(own, closed(end, outcome))(invocation),
      outcome: ({ outcome }) => updateSpan(own, closed(end, outcome))(invocation),
      spanUpdate: ({ info }) => updateSpan(own, updated(info))(invocation),
      spanLinks: ({ links }) => updateSpan(own, withLinks(links))(invocation),
      return: ({ info }) => updateSpan(own, withAttributes(returnAttributes(info)))(invocation),
      exception: (exception) =>
        updateSpan(own, withAttributes(exceptionAttributes(exception)))(invocation),
      log: (log) => onLog(tail, log)(invocation),
      diagnosticChannel: () => invocation,
      streamDiagnostic: () => invocation,
    }),
  );
};

/** Assembles the spans and logs of one Worker invocation from its tail events. */
export const invocationOf =
  (serviceName: string) =>
  (events: readonly TailEvent[]): Invocation => {
    let invocation: Invocation = { traceId: "", serviceName, spans: {}, logs: [] };
    for (const tail of events) {
      invocation = step(invocation, tail);
    }
    return invocation;
  };

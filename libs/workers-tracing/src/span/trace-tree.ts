import {
  Array as Arr,
  Option,
  Order,
  Predicate,
  Record as Rec,
  Schema,
  SchemaGetter,
  String as Str,
  pipe,
} from "effect";

/**
 * Nanoseconds in one millisecond, used to print span durations in milliseconds from OTLP nanosecond
 * timestamps.
 * @hime5 workers-tracing.trace-tree.nanos-per-milli
 */
const NANOS_PER_MILLI = 1_000_000n;

/**
 * Start time given to a span that reports none, so such spans sort before every timed sibling.
 * @hime5 workers-tracing.trace-tree.unknown-start
 */
const UNKNOWN_START = 0n;

/**
 * Indentation level of the top spans of a trace and the step added for each nested child.
 * @hime5 workers-tracing.trace-tree.root-depth
 */
const ROOT_DEPTH = 1;

/**
 * Whitespace repeated once per nesting level when printing the span tree.
 * @hime5 workers-tracing.trace-tree.indent
 */
const INDENT = "  ";

/**
 * OTLP timestamp that arrives as a string or a number and is decoded to a bigint so nanosecond
 * precision survives.
 */
const UnixNano = Schema.Union([Schema.String, Schema.Finite]).pipe(
  Schema.decodeTo(Schema.BigInt, {
    decode: SchemaGetter.transform(BigInt),
    encode: SchemaGetter.transform((value) => value.toString()),
  }),
);

/** Fields of one exported span as Workers Observability stores them in a telemetry event. */
const SpanAnnotations = Schema.Struct({
  service: Schema.optional(Schema.String),
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.optional(Schema.String),
  spanName: Schema.String,
  startTimeUnixNano: Schema.optional(UnixNano),
  endTimeUnixNano: Schema.optional(UnixNano),
  attributes: Schema.optional(Schema.Unknown),
});

/** A span read back from Workers Observability, with its trace, parent, timing and attributes. */
export type ReceivedSpan = typeof SpanAnnotations.Type;

/** Telemetry event shape that carries an OTLP span, used to tell span events apart from logs. */
const SpanEvent = Schema.Struct({
  source: Schema.Struct({ message: Schema.Literal("otlp.span"), annotations: SpanAnnotations }),
});

/** Decoder that yields the span event when a telemetry event is one, and nothing otherwise. */
const decodeSpanEvent = Schema.decodeUnknownOption(SpanEvent);

/** Extracts the span from a telemetry event, or nothing when the event holds no OTLP span. */
export const spanOf = (event: unknown): Option.Option<ReceivedSpan> =>
  Option.map(decodeSpanEvent(event), ({ source }) => source.annotations);

/**
 * Formats the time between a span's start and end in milliseconds, or a question mark when either
 * is missing.
 */
const durationOf = ({ startTimeUnixNano, endTimeUnixNano }: ReceivedSpan): string =>
  pipe(
    Option.all([
      Option.fromUndefinedOr(startTimeUnixNano),
      Option.fromUndefinedOr(endTimeUnixNano),
    ]),
    Option.map(([start, end]) => (end - start) / NANOS_PER_MILLI),
    Option.match({ onNone: () => "? ms", onSome: (millis) => `${millis.toString()} ms` }),
  );

/** Orders spans by when they began, so siblings print in the order they ran. */
const byStart = Order.mapInput(
  Order.BigInt,
  (span: ReceivedSpan) => span.startTimeUnixNano ?? UNKNOWN_START,
);

/**
 * Tells whether a span's parent is absent from the received set, making it a top entry of its
 * trace.
 */
const isRoot =
  (spans: readonly ReceivedSpan[]) =>
  (span: ReceivedSpan): boolean =>
    !pipe(
      spans,
      Arr.some((other) => other.spanId === span.parentSpanId),
    );

/**
 * Picks the spans directly under a parent, or the top spans when there is no parent, sorted by
 * start.
 */
const childrenOf = (
  spans: readonly ReceivedSpan[],
  parent: Option.Option<string>,
): readonly ReceivedSpan[] => {
  const belongs = Option.match(parent, {
    onNone: () => isRoot(spans),
    onSome:
      (id) =>
      (span: ReceivedSpan): boolean =>
        span.parentSpanId === id,
  });
  return pipe(spans, Arr.filter(belongs), Arr.sortBy(byStart));
};

/** Prints a subtree of spans as indented lines of name and duration, one line per span. */
const lines = (
  spans: readonly ReceivedSpan[],
  parent: Option.Option<string>,
  depth: number,
): readonly string[] =>
  Arr.flatMap(childrenOf(spans, parent), (span) => [
    `${Str.repeat(depth)(INDENT)}${span.spanName} (${durationOf(span)})`,
    ...lines(spans, Option.some(span.spanId), depth + ROOT_DEPTH),
  ]);

/** Prints one trace as a header with its id and service followed by its indented span tree. */
const renderTrace = ([traceId, members]: readonly [
  string,
  Arr.NonEmptyReadonlyArray<ReceivedSpan>,
]): string =>
  Arr.join(
    [
      `trace ${traceId} ${Arr.headNonEmpty(members).service ?? ""}`,
      ...lines(members, Option.none(), ROOT_DEPTH),
    ],
    "\n",
  );

/** Groups received spans by the trace they belong to. */
const tracesOf = (
  spans: readonly ReceivedSpan[],
): Record<string, Arr.NonEmptyReadonlyArray<ReceivedSpan>> =>
  pipe(
    spans,
    Arr.groupBy(({ traceId }) => traceId),
  );

/** Lists the ids of every trace among the received spans. */
export const traceIdsOf = (spans: readonly ReceivedSpan[]): readonly string[] =>
  Rec.keys(tracesOf(spans));

/** Prints every received trace as an indented tree, separating traces with a blank line. */
export const render = (spans: readonly ReceivedSpan[]): string =>
  pipe(tracesOf(spans), Rec.toEntries, Arr.map(renderTrace), Arr.join("\n\n"));

/**
 * Tells whether a span of the given name was received, to find expected spans that never arrived.
 */
const isSeenIn =
  (spans: readonly ReceivedSpan[]) =>
  (name: string): boolean =>
    pipe(
      spans,
      Arr.some((span) => span.spanName === name),
    );

/** Span attribute shape that holds the full URL of the request a span served. */
const RequestUrl = Schema.Struct({ url: Schema.Struct({ full: Schema.String }) });

/** Reads the full request URL from span attributes when they carry one. */
const decodeRequestUrl = Schema.decodeUnknownOption(RequestUrl);

/**
 * Query parameter prefix that tags a request sent by the checker so its trace can be found later.
 * @hime5 workers-tracing.trace-tree.marker
 */
const MARKER = "workers-traces";

/**
 * Value set on the tagging query parameter of a checker request.
 * @hime5 workers-tracing.trace-tree.marked
 */
const MARKED = "1";

/**
 * Base used to write the send time into the tagging parameter name, keeping it short.
 * @hime5 workers-tracing.trace-tree.id-radix
 */
const ID_RADIX = 36;

/**
 * Adds a query parameter holding the send time to a URL so the trace started by that request can be
 * told apart.
 */
export const markedAt =
  (sentAt: number) =>
  (url: string): string => {
    const marked = new URL(url);
    marked.searchParams.set(`${MARKER}.${sentAt.toString(ID_RADIX)}`, MARKED);
    return marked.href;
  };

/**
 * Value put in place of every query value so two URLs compare by origin, path and parameter names
 * only.
 * @hime5 workers-tracing.trace-tree.unread-value
 */
const UNREAD_VALUE = "";

/** Reduces a URL to its origin, path and parameter names, or nothing when it does not parse. */
const requestOf = Option.liftThrowable((url: string): string => {
  const { origin, pathname, searchParams } = new URL(url);
  const names = pipe(
    Arr.fromIterable(searchParams.keys()),
    Arr.map((name) => [name, UNREAD_VALUE]),
  );
  return `${origin}${pathname}?${new URLSearchParams(names).toString()}`;
});

/** Builds a test for spans whose request URL matches the sent URL, ignoring query values. */
const startedBy = (url: string) => {
  const sent = requestOf(url);
  return ({ attributes }: ReceivedSpan): boolean =>
    pipe(
      decodeRequestUrl(attributes),
      Option.flatMap((decoded) => requestOf(decoded.url.full)),
      Option.zipWith(sent, (received, wanted) => received === wanted),
      Option.getOrElse(() => false),
    );
};

/** Keeps the spans of every trace that a request to the given URL started. */
export const traceOf =
  (url: string) =>
  (spans: readonly ReceivedSpan[]): readonly ReceivedSpan[] => {
    const traceIds = pipe(
      spans,
      Arr.filter(startedBy(url)),
      Arr.map(({ traceId }) => traceId),
    );
    return pipe(
      spans,
      Arr.filter(({ traceId }) => Arr.contains(traceIds, traceId)),
    );
  };

/** Lists the expected span names that do not appear among the received spans. */
export const missingOf =
  (expected: readonly string[]) =>
  (spans: readonly ReceivedSpan[]): readonly string[] => {
    const isMissing = Predicate.not(isSeenIn(spans));
    return pipe(expected, Arr.filter(isMissing));
  };

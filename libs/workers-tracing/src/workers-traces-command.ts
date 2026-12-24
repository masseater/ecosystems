import { reportFindings } from "@r_masseater/node-repo/findings";
import {
  Array as Arr,
  Clock,
  Config,
  Console,
  Duration,
  Effect,
  Option,
  Predicate,
  Redacted,
  Schedule,
  Schema,
  pipe,
} from "effect";
import { Command, Flag } from "effect/cli";
import {
  HttpClient,
  HttpClientRequest,
  HttpClientResponse,
  HttpIncomingMessage,
} from "effect/http";

import { ObservabilityDenied } from "#/observability-denied.ts";
import {
  TRACE_VERIFY_HEADER,
  markedAt,
  missingOf,
  render,
  spansOf,
  traceIdsOf,
  traceOf,
  verifyMarkerAt,
} from "#/span/index.ts";
import type { ReceivedSpan } from "#/span/index.ts";

type Findings = Parameters<typeof reportFindings>[0]["findings"];

/** @hime5 workers-tracing.workers-traces-command.otel-dataset */
const OTEL_DATASET = "otel";

/** @hime5 workers-tracing.workers-traces-command.workers-dataset */
const WORKERS_DATASET = "cloudflare-workers";

/** @hime5 workers-tracing.workers-traces-command.default-minutes */
const DEFAULT_MINUTES = 15;

/** @hime5 workers-tracing.workers-traces-command.default-limit */
const DEFAULT_LIMIT = 500;

/** @hime5 workers-tracing.workers-traces-command.default-wait-seconds */
const DEFAULT_WAIT_SECONDS = 0;

/** @hime5 workers-tracing.workers-traces-command.retry-seconds */
const RETRY_SECONDS = 10;

/** @hime5 workers-tracing.workers-traces-command.fewest-expected */
const FEWEST_EXPECTED = 0;

/** @hime5 workers-tracing.workers-traces-command.clock-skew-seconds */
const CLOCK_SKEW_SECONDS = 30;

const taggedError = Schema.TaggedError;

class MissingSpans extends taggedError<MissingSpans, { readonly brand: unique symbol }>()(
  "MissingSpans",
  { missing: Schema.Array(Schema.String), isCut: Schema.Boolean, message: Schema.String },
) {}

/** @hime5 workers-tracing.workers-traces-command.query */
type Query = Readonly<{
  account: string;
  service: Option.Option<string>;
  minutes: number;
  limit: number;
  since: Option.Option<number>;
}>;

/** @hime5 workers-tracing.workers-traces-command.filter */
export interface Filter {
  readonly key: string;
  readonly operation: "eq";
  readonly type: "string";
  readonly value: string;
}

const equals = (key: string, value: string): Filter => ({
  key,
  operation: "eq",
  type: "string",
  value,
});

/** @hime5 workers-tracing.workers-traces-command.otel-query-parameters */
export interface OtelQueryParameters {
  datasets: string[];
  filterCombination: "and";
  filters: Filter[];
  needle?: { value: string };
}

export const buildOtelQueryParameters = (
  service: Option.Option<string>,
  narrowed: readonly Filter[],
): OtelQueryParameters => ({
  datasets: [OTEL_DATASET],
  filterCombination: "and",
  filters: [
    ...pipe(
      service,
      Option.map((name) => equals("$metadata.service", name)),
      Option.toArray,
    ),
    ...narrowed,
  ],
});

export const buildWideEventQueryParameters = (
  service: Option.Option<string>,
  marker: string,
): OtelQueryParameters => ({
  datasets: [WORKERS_DATASET],
  filterCombination: "and",
  filters: pipe(
    service,
    Option.map((name) => equals("$metadata.service", name)),
    Option.toArray,
  ),
  needle: { value: marker },
});

/**
 * @hime5 workers-tracing.workers-traces-command.verification-request
 * @internal
 */
export interface VerificationRequest {
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly markedUrl: string;
  readonly marker: string;
}

export const buildVerificationRequest = (url: string, sentAt: number): VerificationRequest => {
  const markedUrl = markedAt(sentAt)(url);
  const marker = verifyMarkerAt(sentAt);
  const request = HttpClientRequest.get(markedUrl).pipe(
    HttpClientRequest.setHeader(TRACE_VERIFY_HEADER, marker),
  );
  return { request, markedUrl, marker };
};

/** @hime5 workers-tracing.workers-traces-command.query-target */
type QueryTarget =
  | Readonly<{ kind: "otel"; narrowed: readonly Filter[] }>
  | Readonly<{ kind: "marked"; marker: string }>
  | Readonly<{ kind: "wide"; marker: string }>;

const parametersFor = (
  service: Option.Option<string>,
  target: QueryTarget,
): OtelQueryParameters => {
  if (target.kind === "wide") {
    return buildWideEventQueryParameters(service, target.marker);
  }
  if (target.kind === "marked") {
    return { ...buildOtelQueryParameters(service, []), needle: { value: target.marker } };
  }
  return buildOtelQueryParameters(service, target.narrowed);
};

/** @hime5 workers-tracing.workers-traces-command.default-api-base-url */
const DEFAULT_API_BASE_URL = "https://api.cloudflare.com/client/v4";

/** @hime5 workers-tracing.workers-traces-command.forbidden */
const FORBIDDEN = 403;

/** @hime5 workers-tracing.workers-traces-command.api-base-url */
const apiBaseUrl = Config.String("CLOUDFLARE_API_BASE_URL").pipe(
  Config.withDefault(DEFAULT_API_BASE_URL),
);

/** @hime5 workers-tracing.workers-traces-command.api-token */
const apiToken = Config.Redacted("CLOUDFLARE_API_TOKEN");

/** @hime5 workers-tracing.workers-traces-command.telemetry-request */
interface TelemetryRequest {
  readonly account: string;
  readonly from: number;
  readonly to: number;
  readonly limit: number;
  readonly parameters: unknown;
}

/** @hime5 workers-tracing.workers-traces-command.event-rows */
const EventRows = Schema.Array(Schema.Unknown);

/** @hime5 workers-tracing.workers-traces-command.event-page */
const EventPage = Schema.Struct({ events: Schema.optional(EventRows) });

/** @hime5 workers-tracing.workers-traces-command.telemetry-events */
const TelemetryEvents = Schema.Struct({
  result: Schema.Struct({ events: Schema.optional(EventPage) }),
});

/** @hime5 workers-tracing.workers-traces-command.api-errors */
const ApiErrors = Schema.Struct({
  errors: Schema.Array(Schema.Struct({ message: Schema.String })),
});

const deniedBy = Effect.fn(function* deniedBy(response: HttpClientResponse.HttpClientResponse) {
  const { errors } = yield* HttpIncomingMessage.schemaBodyJson(ApiErrors)(response);
  const message = pipe(
    errors,
    Arr.map((error) => error.message),
    Arr.join(", "),
  );
  return yield* ObservabilityDenied.make({
    message: `The Cloudflare API token cannot read Workers Observability (${message}); grant it Workers Observability Read`,
  });
});

const eventsIn = Effect.fn(function* eventsIn(response: HttpClientResponse.HttpClientResponse) {
  const ok = yield* HttpClientResponse.filterStatusOk(response);
  const { result } = yield* HttpIncomingMessage.schemaBodyJson(TelemetryEvents)(ok);
  return pipe(
    Option.fromUndefinedOr(result.events),
    Option.flatMapNullishOr(({ events }) => events),
    Option.getOrElse((): readonly unknown[] => []),
  );
});

const queryTelemetry = Effect.fn(function* queryTelemetry({
  account,
  from,
  to,
  limit,
  parameters,
}: TelemetryRequest) {
  const base = yield* apiBaseUrl;
  const token = yield* apiToken;
  const client = yield* HttpClient.HttpClient;
  const request = HttpClientRequest.post(
    `${base}/accounts/${account}/workers/observability/telemetry/query`,
  ).pipe(
    HttpClientRequest.bearerToken(Redacted.value(token)),
    HttpClientRequest.bodyJsonUnsafe({
      queryId: "workers-traces",
      timeframe: { from, to },
      view: "events",
      limit,
      parameters,
    }),
  );
  const response = yield* client.execute(request);
  if (response.status === FORBIDDEN) {
    return yield* deniedBy(response);
  }
  return yield* eventsIn(response);
});

/** @hime5 workers-tracing.workers-traces-command.answer */
type Answer = Readonly<{ spans: readonly ReceivedSpan[]; isCut: boolean }>;

const joined = (answers: readonly Answer[]): Answer => ({
  spans: pipe(
    answers,
    Arr.flatMap(({ spans }) => spans),
  ),
  isCut: pipe(
    answers,
    Arr.some(({ isCut }) => isCut),
  ),
});

const queryEventsWith = Effect.fn(function* queryEventsWith(
  { account, service, minutes, limit, since }: Query,
  target: QueryTarget,
) {
  const to = yield* Clock.currentTimeMillis;
  const from = Option.match(since, {
    onNone: () => to - Duration.toMillis(Duration.minutes(minutes)),
    onSome: (sent) => sent - Duration.toMillis(Duration.seconds(CLOCK_SKEW_SECONDS)),
  });
  const events = yield* queryTelemetry({
    account,
    from,
    to,
    limit,
    parameters: parametersFor(service, target),
  });
  return { spans: pipe(events, Arr.flatMap(spansOf)), isCut: events.length >= limit };
});

const spansWhere = Effect.fn(function* spansWhere(options: Query, narrowed: readonly Filter[]) {
  return yield* queryEventsWith(options, { kind: "otel", narrowed });
});

/** @hime5 workers-tracing.workers-traces-command.marked-target */
interface MarkedTarget {
  readonly url: string;
  readonly marker: string;
}

const dedupeSpans = (spans: readonly ReceivedSpan[]): readonly ReceivedSpan[] => {
  const seen = new Set<string>();
  return pipe(
    spans,
    Arr.filter((span) => {
      const key = `${span.traceId}\0${span.spanId}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    }),
  );
};

const fetchTraces = Effect.fn(function* fetchTraces(
  options: Query,
  matched: readonly ReceivedSpan[],
) {
  const traceIds = traceIdsOf(matched);
  const traces = yield* Effect.forEach(
    traceIds,
    (traceId) => spansWhere(options, [equals("$metadata.traceId", traceId)]),
    { concurrency: "unbounded" },
  );
  const { spans, isCut } = joined(traces);
  return { spans: dedupeSpans([...spans, ...matched]), isCut };
});

const query = Effect.fn(function* query(options: Query, marked: Option.Option<MarkedTarget>) {
  const initial = yield* spansWhere(options, []);
  if (Option.isNone(marked)) {
    return initial;
  }
  const { url, marker } = marked.value;
  const found = joined([
    initial,
    yield* queryEventsWith(options, { kind: "marked", marker }),
    yield* queryEventsWith(options, { kind: "wide", marker }),
  ]);
  const matched = traceOf(url, marker)(found.spans);
  if (!Arr.isReadonlyArrayNonEmpty(matched)) {
    return { spans: matched, isCut: found.isCut };
  }
  return yield* fetchTraces(options, matched);
});

/** @hime5 workers-tracing.workers-traces-command.select */
type Select = (spans: readonly ReceivedSpan[]) => readonly ReceivedSpan[];

/** @hime5 workers-tracing.workers-traces-command.sent */
type Sent = Readonly<{
  select: Select;
  since: Option.Option<number>;
  marked: Option.Option<MarkedTarget>;
}>;

const send = Effect.fn(function* send(url: string) {
  const sentAt = yield* Clock.currentTimeMillis;
  const { request, markedUrl, marker } = buildVerificationRequest(url, sentAt);
  yield* HttpClient.execute(request);
  return {
    select: traceOf(markedUrl, marker),
    since: Option.some(sentAt),
    marked: Option.some({ url: markedUrl, marker }),
  } satisfies Sent;
});

const check = Effect.fn(function* check(
  options: Omit<Query, "since">,
  { select, since, marked }: Sent,
  expected: readonly string[],
) {
  const answer = yield* query({ ...options, since }, marked);
  const spans = select(answer.spans);
  const missing = missingOf(expected)(spans);
  if (Arr.isReadonlyArrayNonEmpty(missing)) {
    return yield* MissingSpans.make({
      missing,
      isCut: answer.isCut,
      message: `Missing spans: ${Arr.join(missing, ", ")}`,
    });
  }
  return { spans, isCut: answer.isCut };
});

/** @hime5 workers-tracing.workers-traces-command.retry-interval */
const retryInterval = Schedule.spaced(Duration.seconds(RETRY_SECONDS));

const retryFor = (seconds: number): Schedule.Schedule<number> =>
  retryInterval.pipe(Schedule.upTo({ duration: Duration.seconds(seconds) }));

const cutNote = (limit: number): string =>
  `the API returned ${String(limit)} events, the most that --limit asks for, so others were left out; add --service or raise --limit`;

const messageOf = (name: string, limit: number, isCut: boolean): string => {
  if (isCut) {
    return `Missing span: ${name} (${cutNote(limit)})`;
  }
  return `Missing span: ${name}`;
};

const findingsOf = (
  { file, limit }: Readonly<{ file: string; limit: number }>,
  { missing, isCut }: MissingSpans,
): Findings =>
  pipe(
    missing,
    Arr.map((name) => ({
      rule: "workers-traces/missing-span",
      file,
      message: messageOf(name, limit, isCut),
    })),
  );

const printed = Effect.fn(function* printed({ spans, isCut }: Answer, limit: number) {
  yield* Console.log(render(spans));
  if (isCut) {
    yield* Console.error(`Not every span is shown: ${cutNote(limit)}`);
  }
});

/** @hime5 workers-tracing.workers-traces-command.account-config */
const accountConfig = Config.String("CLOUDFLARE_ACCOUNT_ID");

/**
 * @hime5 workers-tracing.workers-traces-command.command
 * @internal
 */
export const command = Command.make(
  "workers-traces",
  {
    account: Flag.String("account").pipe(
      Flag.withFallbackConfig(accountConfig),
      Flag.withDescription("Cloudflare account ID"),
    ),
    service: Flag.String("service").pipe(
      Flag.optional,
      Flag.withDescription("Show only the spans of this Worker"),
    ),
    minutes: Flag.Int("minutes").pipe(
      Flag.withDefault(DEFAULT_MINUTES),
      Flag.withDescription("How far back to look"),
    ),
    limit: Flag.Int("limit").pipe(
      Flag.withDefault(DEFAULT_LIMIT),
      Flag.withDescription("Most spans to read"),
    ),
    request: Flag.String("request").pipe(
      Flag.optional,
      Flag.withDescription("Send a GET to this URL first and look only at the trace it starts"),
    ),
    expect: Flag.String("expect").pipe(
      Flag.between(FEWEST_EXPECTED, Number.POSITIVE_INFINITY),
      Flag.withDescription("Span name that must be present; fails when any is missing"),
    ),
    wait: Flag.Int("wait").pipe(
      Flag.withDefault(DEFAULT_WAIT_SECONDS),
      Flag.withDescription("Seconds to keep retrying until every expected span arrives"),
    ),
  },
  ({ expect, wait, request, ...options }) =>
    Effect.gen(function* run() {
      const sent = yield* Option.match(request, {
        onNone: () =>
          Effect.succeed<Sent>({
            select: (spans) => spans,
            since: Option.none(),
            marked: Option.none(),
          }),
        onSome: send,
      });
      const file = Option.getOrElse(request, () =>
        Option.getOrElse(options.service, () => options.account),
      );
      const findings = yield* check(options, sent, expect).pipe(
        Effect.retry({ schedule: retryFor(wait), while: Predicate.isTagged("MissingSpans") }),
        Effect.flatMap((answer) => printed(answer, options.limit)),
        Effect.as<Findings>([]),
        Effect.catchTag("MissingSpans", (failure) =>
          Effect.succeed(findingsOf({ file, limit: options.limit }, failure)),
        ),
      );
      yield* reportFindings({ findings });
    }),
);

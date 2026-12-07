import { CredentialsFromEnv } from "@distilled.cloud/cloudflare/Credentials";
import { queryObservabilityTelemetry } from "@distilled.cloud/cloudflare/workers";
import { runMainWith } from "@r_masseater/node-repo/node-main";
import {
  Array as Arr,
  Clock,
  Config,
  Console,
  Duration,
  Effect,
  Option,
  Predicate,
  Schedule,
  Schema,
  pipe,
} from "effect";
import { Command, Flag } from "effect/cli";
import { HttpClient } from "effect/http";

import { markedAt, missingOf, render, spanOf, traceIdsOf, traceOf } from "#/span/index.ts";
import type { ReceivedSpan } from "#/span/index.ts";
import packageJson from "#package.json" with { type: "json" };

/**
 * Name of the Worker that logs received spans, used when neither a flag nor the environment gives
 * one.
 * @hime5 workers-tracing.workers-traces-command.default-sink
 */
const DEFAULT_SINK = "workers-tracing-sink";

/**
 * How far back spans are read when no request marks the start.
 * @hime5 workers-tracing.workers-traces-command.default-minutes
 */
const DEFAULT_MINUTES = 15;

/**
 * Most span events read from the observability query.
 * @hime5 workers-tracing.workers-traces-command.default-limit
 */
const DEFAULT_LIMIT = 500;

/**
 * Retry window when not asked to wait, so missing spans fail at once.
 * @hime5 workers-tracing.workers-traces-command.default-wait-seconds
 */
const DEFAULT_WAIT_SECONDS = 0;

/**
 * Pause between attempts while waiting for late spans.
 * @hime5 workers-tracing.workers-traces-command.retry-seconds
 */
const RETRY_SECONDS = 10;

/**
 * Lower bound on the expected span flags, so none may be given.
 * @hime5 workers-tracing.workers-traces-command.fewest-expected
 */
const FEWEST_EXPECTED = 0;

/**
 * Margin before the request's send time that the query starts from, covering clock differences with
 * Cloudflare.
 * @hime5 workers-tracing.workers-traces-command.clock-skew-seconds
 */
const CLOCK_SKEW_SECONDS = 30;

/** Alias for the tagged error constructor used to declare MissingSpans. */
const taggedError = Schema.TaggedError;

class MissingSpans extends taggedError<MissingSpans, { readonly brand: unique symbol }>()(
  "MissingSpans",
  { missing: Schema.Array(Schema.String), message: Schema.String },
) {}

/** Account, sink, optional service, window and limit that select span events. */
type Query = Readonly<{
  account: string;
  sink: string;
  service: Option.Option<string>;
  minutes: number;
  limit: number;
  since: Option.Option<number>;
}>;

/** Builds a string equality filter for the observability query. */
const equals = (key: string, value: string) =>
  ({ key, operation: "eq", type: "string", value }) as const;

/** Equality filter on one field of the logged span events. */
type Filter = ReturnType<typeof equals>;

/**
 * Reads the span events the sink logged in the window, narrowed by extra filters, and decodes them.
 */
const spansWhere = Effect.fn("workers-traces.spansWhere")(function* spansWhere(
  { account, sink, service, minutes, limit, since }: Query,
  narrowed: readonly Filter[],
) {
  const to = yield* Clock.currentTimeMillis;
  const from = Option.match(since, {
    onNone: () => to - Duration.toMillis(Duration.minutes(minutes)),
    onSome: (sent) => sent - Duration.toMillis(Duration.seconds(CLOCK_SKEW_SECONDS)),
  });
  const response = yield* queryObservabilityTelemetry({
    accountId: account,
    queryId: "workers-traces",
    timeframe: { from, to },
    view: "events",
    limit,
    parameters: {
      datasets: ["cloudflare-workers"],
      filterCombination: "and",
      filters: [
        equals("$metadata.service", sink),
        equals("$metadata.message", "otlp.span"),
        ...pipe(
          service,
          Option.map((name) => equals("annotations.service", name)),
          Option.toArray,
        ),
        ...narrowed,
      ],
    },
  });
  return pipe(
    Option.fromNullishOr(response.events),
    Option.flatMapNullishOr(({ events }) => events),
    Option.getOrElse((): readonly unknown[] => []),
    Arr.map((event) => spanOf(event)),
    Arr.getSomes,
  );
});

/** Reads all spans, or when a request was marked, every span of the traces that request started. */
const query = Effect.fn("workers-traces.query")(function* query(
  options: Query,
  marked: Option.Option<string>,
) {
  if (Option.isNone(marked)) {
    return yield* spansWhere(options, []);
  }
  const started = yield* spansWhere(options, [
    equals("annotations.attributes.url.full", marked.value),
  ]);
  const traces = yield* Effect.forEach(
    traceIdsOf(started),
    (traceId) => spansWhere(options, [equals("annotations.traceId", traceId)]),
    { concurrency: "unbounded" },
  );
  return Arr.flatten(traces);
});

/** Picks the spans of interest out of those read. */
type Select = (spans: readonly ReceivedSpan[]) => readonly ReceivedSpan[];

/**
 * What sending the marked request leaves behind: how to pick its trace, when it was sent and its
 * marked URL.
 */
type Sent = Readonly<{
  select: Select;
  since: Option.Option<number>;
  marked: Option.Option<string>;
}>;

/** Sends a GET to a URL marked with the send time and returns how to find the trace it started. */
const send = Effect.fn("workers-traces.send")(function* send(url: string) {
  const sentAt = yield* Clock.currentTimeMillis;
  const marked = markedAt(sentAt)(url);
  yield* HttpClient.get(marked);
  return {
    select: traceOf(marked),
    since: Option.some(sentAt),
    marked: Option.some(marked),
  } satisfies Sent;
});

/** Reads the spans and fails with MissingSpans when any expected span name is absent. */
const check = Effect.fn("workers-traces.check")(function* check(
  options: Omit<Query, "since">,
  { select, since, marked }: Sent,
  expected: readonly string[],
) {
  const traces = yield* query({ ...options, since }, marked);
  const spans = select(traces);
  const missing = missingOf(expected)(spans);
  if (Arr.isReadonlyArrayNonEmpty(missing)) {
    return yield* MissingSpans.make({
      missing,
      message: `Missing spans: ${Arr.join(missing, ", ")}`,
    });
  }
  return spans;
});

/**
 * Fixed spacing between checks while waiting for late spans.
 * @hime5 workers-tracing.workers-traces-command.retry-interval
 */
const retryInterval = Schedule.spaced(Duration.seconds(RETRY_SECONDS));

/** Retries at the fixed interval until the given number of seconds has passed. */
const retryFor = (seconds: number): Schedule.Schedule<number> =>
  retryInterval.pipe(Schedule.upTo({ duration: Duration.seconds(seconds) }));

/**
 * Environment variable the account flag falls back to.
 * @hime5 workers-tracing.workers-traces-command.account-config
 */
const accountConfig = Config.String("CLOUDFLARE_ACCOUNT_ID");

/**
 * Environment variable the sink flag falls back to.
 * @hime5 workers-tracing.workers-traces-command.sink-config
 */
const sinkConfig = Config.String("WORKERS_TRACES_SINK");

/**
 * CLI that reads the spans a Worker sent to the trace sink, optionally triggering a request first
 * and requiring named spans.
 * @hime5 workers-tracing.workers-traces-command.command
 */
const command = Command.make(
  "workers-traces",
  {
    account: Flag.String("account").pipe(
      Flag.withFallbackConfig(accountConfig),
      Flag.withDescription("Cloudflare account ID"),
    ),
    sink: Flag.String("sink").pipe(
      Flag.withFallbackConfig(sinkConfig),
      Flag.withDefault(DEFAULT_SINK),
      Flag.withDescription("Name of the traceSink Worker that logs the received spans"),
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
      const spans = yield* check(options, sent, expect).pipe(
        Effect.retry({ schedule: retryFor(wait), while: Predicate.isTagged("MissingSpans") }),
      );
      yield* Console.log(render(spans));
    }),
);

/**
 * Entry point that runs the workers-traces CLI with Cloudflare credentials from the environment.
 */
export const runWorkersTraces = (): void => {
  command.pipe(
    Command.run({ version: packageJson.version }),
    runMainWith({ serviceName: "workers-traces", services: CredentialsFromEnv }),
  );
};

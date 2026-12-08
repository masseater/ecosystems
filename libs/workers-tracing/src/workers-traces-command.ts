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

/** @hime5 workers-tracing.workers-traces-command.default-sink Name of the Worker that logs received spans, used when neither a flag nor the environment gives one. */
const DEFAULT_SINK = "workers-tracing-sink";

/** @hime5 workers-tracing.workers-traces-command.default-minutes How far back spans are read when no request marks the start. */
const DEFAULT_MINUTES = 15;

/** @hime5 workers-tracing.workers-traces-command.default-limit Most span events read from the observability query. */
const DEFAULT_LIMIT = 500;

/** @hime5 workers-tracing.workers-traces-command.default-wait-seconds Retry window when not asked to wait, so missing spans fail at once. */
const DEFAULT_WAIT_SECONDS = 0;

/** @hime5 workers-tracing.workers-traces-command.retry-seconds Pause between attempts while waiting for late spans. */
const RETRY_SECONDS = 10;

/** @hime5 workers-tracing.workers-traces-command.fewest-expected Lower bound on the expected span flags, so none may be given. */
const FEWEST_EXPECTED = 0;

/** @hime5 workers-tracing.workers-traces-command.clock-skew-seconds Margin before the request's send time that the query starts from, covering clock differences with Cloudflare. */
const CLOCK_SKEW_SECONDS = 30;

const taggedError = Schema.TaggedError;

class MissingSpans extends taggedError<MissingSpans, { readonly brand: unique symbol }>()(
  "MissingSpans",
  { missing: Schema.Array(Schema.String), message: Schema.String },
) {}

type Query = Readonly<{
  account: string;
  sink: string;
  service: Option.Option<string>;
  minutes: number;
  limit: number;
  since: Option.Option<number>;
}>;

const equals = (key: string, value: string) =>
  ({ key, operation: "eq", type: "string", value }) as const;

type Filter = ReturnType<typeof equals>;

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

type Select = (spans: readonly ReceivedSpan[]) => readonly ReceivedSpan[];

type Sent = Readonly<{
  select: Select;
  since: Option.Option<number>;
  marked: Option.Option<string>;
}>;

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

/** @hime5 workers-tracing.workers-traces-command.retry-interval Fixed spacing between checks while waiting for late spans. */
const retryInterval = Schedule.spaced(Duration.seconds(RETRY_SECONDS));

const retryFor = (seconds: number): Schedule.Schedule<number> =>
  retryInterval.pipe(Schedule.upTo({ duration: Duration.seconds(seconds) }));

/** @hime5 workers-tracing.workers-traces-command.account-config Environment variable the account flag falls back to. */
const accountConfig = Config.String("CLOUDFLARE_ACCOUNT_ID");

/** @hime5 workers-tracing.workers-traces-command.sink-config Environment variable the sink flag falls back to. */
const sinkConfig = Config.String("WORKERS_TRACES_SINK");

/** @hime5 workers-tracing.workers-traces-command.command CLI that reads the spans a Worker sent to the trace sink, optionally triggering a request first and requiring named spans. */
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

export const runWorkersTraces = (): void => {
  command.pipe(
    Command.run({ version: packageJson.version }),
    runMainWith({ serviceName: "workers-traces", services: CredentialsFromEnv }),
  );
};

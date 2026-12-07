import { Workers } from "@alchemy.run/cloudflare";
import { makeRandom } from "alchemy";
import { map } from "alchemy/Output";
import { Effect, Redacted } from "effect";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

/** Optional settings of the trace sink: destination name, Worker name, Logpush and CPU limit. */
export interface TraceSinkProps {
  readonly destination?: string;
  readonly workerName?: string;
  readonly logpush?: boolean;
  readonly cpuMs?: number;
}

/**
 * Name of the Workers observability destination that traces go to when none is given.
 * @hime5 workers-otel.trace-sink.default-destination
 */
export const DEFAULT_DESTINATION = "workers-tracing";

/**
 * CPU time limit in milliseconds given to the sink Worker when none is set.
 * @hime5 workers-otel.trace-sink.default-cpu-ms
 */
const DEFAULT_CPU_MS = 1000;

/** Filesystem path of the bundled sink Worker entry that the deploy uploads. */
const sinkMain = (): string =>
  decodeURIComponent(
    new URL(import.meta.resolve("@r_masseater/workers-otel/workers-tracing/trace-sink-worker"))
      .pathname,
  );

/**
 * Deploys a Worker that receives OTLP traces behind a random bearer token and registers it as a
 * Workers observability destination that exports traces to it.
 */
export const traceSink = Effect.fn("traceSink")(function* traceSink({
  destination = DEFAULT_DESTINATION,
  workerName = `${destination}-sink`,
  logpush = true,
  cpuMs = DEFAULT_CPU_MS,
}: TraceSinkProps = {}) {
  const token = yield* makeRandom("TraceSinkToken");
  const sink = yield* Workers.Worker("TraceSink", {
    name: workerName,
    main: sinkMain(),
    compatibility: { date: COMPATIBILITY_DATE },
    logpush,
    limits: { cpuMs },
    env: { TRACE_SINK_TOKEN: token },
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: false, persist: true },
      traces: { enabled: false },
      issues: { enabled: true },
    },
  });
  return yield* Workers.ObservabilityDestination("Traces", {
    name: destination,
    url: map(sink.url, (url) => new URL("/v1/traces", url).href),
    headers: {
      authorization: map(token, (value) => Redacted.make(`Bearer ${Redacted.value(value)}`)),
    },
    logpushDataset: "opentelemetry-traces",
  });
});

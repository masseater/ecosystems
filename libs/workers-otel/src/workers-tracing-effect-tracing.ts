import { layer as cloudflareTracer } from "@alchemy.run/cloudflare/Workers/CloudflareTracer";
import { Effect, Exit, Layer, Logger, Option, Predicate, Tracer, pipe } from "effect";

import { withException } from "#/exception/index.ts";
import { failures } from "#/failure.ts";
import { nativeTraceId } from "#/native-trace/index.ts";
import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";
import { PlatformTraceId } from "#/tail-sampling/index.ts";

/** @hime5 workers-otel.workers-tracing-effect-tracing.console-logger */
const consoleLogger = Logger.formatStructured.pipe(withException, Logger.withLeveledConsole);

const answered = (exit: Exit.Exit<unknown, unknown>): Exit.Exit<unknown, unknown> => {
  if (Exit.isFailure(exit) && exit.cause.pipe(failures, Option.isNone)) {
    return Exit.void;
  }
  return exit;
};

/** @hime5 workers-otel.workers-tracing-effect-tracing.span-start */
type SpanStart =
  Parameters<Tracer.Tracer["span"]> extends readonly [infer Options] ? Options : never;

const continuedFrom =
  (live: ReadonlyMap<string, Tracer.Span>) =>
  (options: SpanStart): SpanStart =>
    pipe(
      options.parent,
      Option.filter((parent): parent is Tracer.ExternalSpan =>
        Predicate.isTagged(parent, "ExternalSpan"),
      ),
      Option.flatMap((parent) => Option.fromUndefinedOr(live.get(parent.spanId))),
      Option.match({
        onNone: () => options,
        onSome: (span) => ({ ...options, parent: Option.some(span), root: false }),
      }),
    );

const answersAreNotFailures = (tracer: Tracer.Tracer): Tracer.Tracer => {
  const live = new Map<string, Tracer.Span>();
  const continued = continuedFrom(live);
  return Tracer.make({
    span: (options) => {
      const span = tracer.span(continued(options));
      const end = span.end.bind(span);
      live.set(span.spanId, span);
      return Object.assign(span, {
        end: (endTime: bigint, exit: Exit.Exit<unknown, unknown>): void => {
          live.delete(span.spanId);
          end(endTime, answered(exit));
        },
      });
    },
    ...pipe(
      Option.fromUndefinedOr(tracer.context),
      Option.match({ onNone: () => ({}), onSome: (context) => ({ context }) }),
    ),
  });
};

/** @hime5 workers-otel.workers-tracing-effect-tracing.answering-tracer */
const answeringTracer = Layer.effect(
  Tracer.Tracer,
  Effect.tracer.pipe(Effect.map(answersAreNotFailures)),
).pipe(Layer.provide(cloudflareTracer));

/** @hime5 workers-otel.workers-tracing-effect-tracing.layer */
export const layer: Layer.Layer<never> = Layer.mergeAll(
  answeringTracer,
  Logger.layer([consoleLogger]),
  Layer.succeed(PlatformTraceId, nativeTraceId),
);

export const runner: Runner = runnerWith(layer);

export const run: Run<never> = runner(Layer.empty);

export type { Run, Runner } from "#/run.ts";
export {
  CurrentTailSampleBuffer,
  DEFAULT_SLOW_THRESHOLD_MS,
  DEFAULT_TAIL_SAMPLE_RATE,
  TRACE_VERIFY_HEADER,
  createTailSampleBuffer,
  formatWideEvent,
  recordTailLog,
  recordTailSpan,
  shouldFlushTailSample,
  withTailSampling,
} from "#/tail-sampling/index.ts";
export type {
  TailSampleBuffer,
  TailSampleDecisionInput,
  TailSampleLogEntry,
  TailSampleSpanSummary,
  TailSamplingOptions,
  WideEvent,
  WideEventInput,
} from "#/tail-sampling/index.ts";

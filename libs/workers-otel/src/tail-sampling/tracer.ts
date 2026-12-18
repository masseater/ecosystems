import { Exit, Option, Predicate, Record as Rec, Tracer, pipe } from "effect";

import type { TailSampleBuffer, TailSampleSpanSummary } from "./decision.ts";

/** @hime5 workers-otel.tail-sampling.tracer.zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.tracer.nanos-per-ms */
const NANOS_PER_MS = 1_000_000;

const spanStatusOf = (exit: Exit.Exit<unknown, unknown>): TailSampleSpanSummary["status"] => {
  if (Exit.isFailure(exit)) {
    return "error";
  }
  return "ok";
};

const attributesOf = (
  entries: ReadonlyMap<string, unknown>,
): Readonly<{ attributes?: Readonly<Record<string, unknown>> }> => {
  if (entries.size === ZERO) {
    return {};
  }
  return { attributes: Rec.fromEntries(entries) };
};

const optionalContext = (
  parentTracer: Tracer.Tracer,
): Readonly<{ context?: NonNullable<Tracer.Tracer["context"]> }> => {
  if (Predicate.isNotUndefined(parentTracer.context)) {
    return { context: parentTracer.context };
  }
  return {};
};

export const tailSamplingTracer = (
  parentTracer: Tracer.Tracer,
  buffer: TailSampleBuffer,
  onTraceId: (traceId: string) => void,
): Tracer.Tracer =>
  Tracer.make({
    span: (options) => {
      const inner = parentTracer.span(options);
      onTraceId(inner.traceId);
      const originalEnd = inner.end.bind(inner);
      return Object.assign(inner, {
        end: (endTime: bigint, exit: Exit.Exit<unknown, unknown>): void => {
          originalEnd(endTime, exit);
          const durationMs = Math.max(ZERO, Number(endTime - options.startTime) / NANOS_PER_MS);
          buffer.recordSpan({
            name: options.name,
            durationMs,
            status: spanStatusOf(exit),
            ...attributesOf(inner.attributes),
          });
        },
      });
    },
    ...optionalContext(parentTracer),
  });

export const initialTraceIdOf = (
  explicitTraceId: string | undefined,
  nativeTraceId: Option.Option<string>,
  currentSpan: Option.Option<Tracer.AnySpan>,
): Option.Option<string> =>
  pipe(
    Option.fromUndefinedOr(explicitTraceId),
    Option.orElse(() => nativeTraceId),
    Option.orElse(() =>
      pipe(
        currentSpan,
        Option.map((span) => span.traceId),
      ),
    ),
  );

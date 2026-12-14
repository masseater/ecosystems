import { tracing } from "cloudflare:workers";
import { Exit, Layer, Logger, Option, Predicate, Tracer, pipe } from "effect";
import type { Fiber } from "effect";

import { capture } from "#/context.ts";
import type { RunInContext } from "#/context.ts";
import { withException } from "#/exception/index.ts";
import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";
import { markCause } from "#/span/index.ts";

/** @hime5 workers-otel.workers-tracing-effect-tracing.mirror */
interface Mirror {
  readonly runInContext: RunInContext;
  readonly span: Span;
}

/** @hime5 workers-otel.workers-tracing-effect-tracing.mirrors */
const mirrors = new WeakMap<Tracer.AnySpan, Mirror>();

/** @hime5 workers-otel.workers-tracing-effect-tracing.fiber-contexts */
const fiberContexts = new WeakMap<Fiber.Fiber<unknown, unknown>, RunInContext>();

const nearestMirror = (span: Option.Option<Tracer.AnySpan>): Option.Option<Mirror> =>
  pipe(
    span,
    Option.flatMap((current) =>
      pipe(
        Option.fromUndefinedOr(mirrors.get(current)),
        Option.orElse(() => {
          if (Predicate.isTagged(current, "Span")) {
            return nearestMirror(current.parent);
          }
          return Option.none();
        }),
      ),
    ),
  );

const fiberContext = (fiber: Fiber.Fiber<unknown, unknown>): RunInContext =>
  fiberContexts.getOrInsertComputed(fiber, () => capture());

const contextOf = (fiber: Fiber.Fiber<unknown, unknown>): RunInContext =>
  pipe(
    nearestMirror(Option.fromUndefinedOr(fiber.cache.span)),
    Option.match({ onNone: () => fiberContext(fiber), onSome: (mirror) => mirror.runInContext }),
  );

const isScalar = (value: unknown): value is boolean | number | string =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value);

const withPlatformIds = (native: Tracer.NativeSpan, span: Span): void => {
  if (span.isTraced) {
    const { traceId, spanId } = span.spanContext();
    Object.defineProperties(native, { traceId: { value: traceId }, spanId: { value: spanId } });
  }
};

const mirrored = (native: Tracer.NativeSpan, mirror: Mirror): Tracer.Span => {
  mirrors.set(native, mirror);
  withPlatformIds(native, mirror.span);
  return Object.assign(native, {
    attribute: (key: string, value: unknown): void => {
      Tracer.NativeSpan.prototype.attribute.call(native, key, value);
      if (isScalar(value)) {
        mirror.span.setAttribute(key, value);
      }
    },
    end: (endTime: bigint, exit: Exit.Exit<unknown, unknown>): void => {
      Tracer.NativeSpan.prototype.end.call(native, endTime, exit);
      if (Exit.isFailure(exit)) {
        markCause(exit.cause)(mirror.span);
        const errorType = native.attributes.get("error.type");
        if (Predicate.isString(errorType)) {
          mirror.span.setAttribute("error.type", errorType);
        }
      }
      mirror.span.end();
    },
  });
};

/** @hime5 workers-otel.workers-tracing-effect-tracing.workers-tracer */
const workersTracer = Tracer.make({
  span: (options) => {
    const native = new Tracer.NativeSpan(options);
    if (!options.sampled) {
      return native;
    }
    const start = (): Tracer.Span =>
      tracing.startActiveSpan(options.name, (span) =>
        mirrored(native, { runInContext: capture(), span }),
      );
    return pipe(
      nearestMirror(options.parent),
      Option.match({ onNone: start, onSome: (parent) => parent.runInContext(start) }),
    );
  },
  context: (primitive, fiber) =>
    contextOf(fiber)(() => primitive["~effect/Effect/evaluate"](fiber)),
});

const inSpanContext = <Message>(
  logger: Logger.Logger<Message, void>,
): Logger.Logger<Message, void> =>
  Logger.make((options) => {
    contextOf(options.fiber)(() => {
      logger.log(options);
    });
  });

/** @hime5 workers-otel.workers-tracing-effect-tracing.console-logger */
const consoleLogger = Logger.formatStructured.pipe(
  withException,
  Logger.withLeveledConsole,
  inSpanContext,
);

/** @hime5 workers-otel.workers-tracing-effect-tracing.layer */
export const layer: Layer.Layer<never> = Layer.mergeAll(
  Layer.succeed(Tracer.Tracer, workersTracer),
  Logger.layer([consoleLogger]),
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

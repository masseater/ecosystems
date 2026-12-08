import { tracing } from "cloudflare:workers";
import { Exit, Layer, Logger, Option, Predicate, Tracer, pipe } from "effect";
import type { Fiber } from "effect";

import { capture } from "#/context.ts";
import type { RunInContext } from "#/context.ts";
import { runnerWith } from "#/run.ts";
import type { Run, Runner } from "#/run.ts";
import { markCause } from "#/span/index.ts";

/** Workers span that shadows an Effect span, with the context it runs in. */
interface Mirror {
  readonly runInContext: RunInContext;
  readonly span: Span;
}

/**
 * Links each Effect span to the Workers span that mirrors it.
 * @hime5 workers-otel.workers-tracing-effect-tracing.mirrors
 */
const mirrors = new WeakMap<Tracer.AnySpan, Mirror>();

/**
 * Remembers the Workers context captured for each fiber that runs outside any mirrored span.
 * @hime5 workers-otel.workers-tracing-effect-tracing.fiber-contexts
 */
const fiberContexts = new WeakMap<Fiber.Fiber<unknown, unknown>, RunInContext>();

/** Finds the mirrored Workers span of a span or of its closest traced ancestor. */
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

/** Gives a fiber's saved Workers context, capturing it on first use. */
const fiberContext = (fiber: Fiber.Fiber<unknown, unknown>): RunInContext =>
  fiberContexts.getOrInsertComputed(fiber, () => capture());

/** Picks the Workers context a fiber should run in: its nearest mirrored span's, or its own. */
const contextOf = (fiber: Fiber.Fiber<unknown, unknown>): RunInContext =>
  pipe(
    nearestMirror(Option.fromUndefinedOr(fiber.cache.span)),
    Option.match({ onNone: () => fiberContext(fiber), onSome: (mirror) => mirror.runInContext }),
  );

/** Tells whether a value can be written as a Workers span attribute. */
const isScalar = (value: unknown): value is boolean | number | string =>
  Predicate.isString(value) || Predicate.isNumber(value) || Predicate.isBoolean(value);

/**
 * Makes an Effect span copy its scalar attributes, failure and end to the Workers span that mirrors
 * it.
 */
const mirrored = (native: Tracer.NativeSpan, mirror: Mirror): Tracer.Span => {
  mirrors.set(native, mirror);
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

/**
 * Effect tracer that opens a Workers span for every sampled Effect span and runs fibers inside it.
 * @hime5 workers-otel.workers-tracing-effect-tracing.workers-tracer
 */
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

/**
 * Makes a logger write inside the fiber's Workers span context, so log lines attach to the trace.
 */
const inSpanContext = <Message>(
  logger: Logger.Logger<Message, void>,
): Logger.Logger<Message, void> =>
  Logger.make((options) => {
    contextOf(options.fiber)(() => {
      logger.log(options);
    });
  });

/**
 * Structured console logger whose lines are tied to the active Workers span.
 * @hime5 workers-otel.workers-tracing-effect-tracing.console-logger
 */
const consoleLogger = Logger.formatStructured.pipe(Logger.withLeveledConsole, inSpanContext);

/**
 * Provides the Workers tracer and the span-aware console logger to Effect programs.
 * @hime5 workers-otel.workers-tracing-effect-tracing.layer
 */
export const layer: Layer.Layer<never> = Layer.mergeAll(
  Layer.succeed(Tracer.Tracer, workersTracer),
  Logger.layer([consoleLogger]),
);

/** Builds run functions whose effects are traced through Workers spans. */
export const runner: Runner = runnerWith(layer);

/** Runs an effect with no extra services under Workers tracing. */
export const run: Run<never> = runner(Layer.empty);

export type { Run, Runner } from "#/run.ts";

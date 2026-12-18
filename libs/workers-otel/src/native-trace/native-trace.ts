import workerdModule from "alchemy/Workers/Workerd/Module";
import { Effect, Option, pipe } from "effect";

/** @hime5 workers-otel.native-trace.tracing-module */
type TracingModule = Readonly<{
  env: Readonly<Record<string, unknown>>;
  tracing?: Readonly<{ getActiveSpan: () => Span | undefined }> | undefined;
}>;

/** @hime5 workers-otel.native-trace.tracing-module-effect */
const tracingModule: Effect.Effect<TracingModule> = workerdModule;

export const nativeTraceId: Effect.Effect<Option.Option<string>> = tracingModule.pipe(
  Effect.map(({ tracing }) =>
    pipe(
      Option.fromUndefinedOr(tracing),
      Option.flatMap((module) => Option.fromUndefinedOr(module.getActiveSpan())),
      Option.filter((span) => span.isTraced),
      Option.map((span) => span.spanContext().traceId),
    ),
  ),
);

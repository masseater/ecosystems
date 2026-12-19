import { Config, Effect, Option, Predicate } from "effect";
import type { Tracer } from "effect";
import { Headers, HttpTraceContext } from "effect/http";
import { ChildProcess } from "effect/process";

/** @hime5 node-repo.process-trace.traceparent-variable */
const TRACEPARENT_VARIABLE = "TRACEPARENT";

/** @hime5 node-repo.process-trace.traceparent-header */
const TRACEPARENT_HEADER = "traceparent";

const isRecorded = (parent: Tracer.ExternalSpan): boolean => parent.sampled;

const parentOf = (traceparent: string): Option.Option<Tracer.ExternalSpan> =>
  HttpTraceContext.w3c(Headers.fromInput({ [TRACEPARENT_HEADER]: traceparent })).pipe(
    Option.filter(isRecorded),
  );

/** @hime5 node-repo.process-trace.environment-parent */
const environmentParent: Effect.Effect<Option.Option<Tracer.ExternalSpan>> = Config.option(
  Config.NonEmptyString(TRACEPARENT_VARIABLE),
).pipe(Effect.orElseSucceed(Option.none), Effect.map(Option.flatMap(parentOf)));

/** @internal */
export const withEnvironmentParent = <Success, Failure, Requirements>(
  effect: Effect.Effect<Success, Failure, Requirements>,
): Effect.Effect<Success, Failure, Requirements> =>
  environmentParent.pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => effect,
        onSome: (parent) => Effect.withParentSpan(effect, parent),
      }),
    ),
  );

const withVariable =
  (traceparent: string) =>
  (command: ChildProcess.Command): ChildProcess.Command => {
    if (ChildProcess.isPipedCommand(command)) {
      const rewrite = withVariable(traceparent);
      return rewrite(command.left).pipe(
        ChildProcess.pipeTo(rewrite(command.right), command.options),
      );
    }
    return ChildProcess.make(command.command, command.args, {
      ...command.options,
      env: { ...command.options.env, [TRACEPARENT_VARIABLE]: traceparent },
      extendEnv: Predicate.isUndefined(command.options.env) || command.options.extendEnv === true,
    });
  };

/** @internal */
export const withTraceparent =
  (span: Tracer.Span) =>
  (command: ChildProcess.Command): ChildProcess.Command =>
    Option.match(Headers.get(HttpTraceContext.toHeaders(span), TRACEPARENT_HEADER), {
      onNone: () => command,
      onSome: (traceparent) => withVariable(traceparent)(command),
    });

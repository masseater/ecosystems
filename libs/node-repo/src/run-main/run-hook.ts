import { Cause, Effect, Layer, Option } from "effect";
import type { Stdio } from "effect";

import { isHookBlocked, writeStderr } from "./hook-io.ts";
import type { HookBlocked } from "./hook-io.ts";
import { runMainWith } from "./run-main.ts";
import type { Platform, Run } from "./run-main.ts";

/** Finds the block a hook raised in a failure. */
const blockedIn = <Failure>(cause: Cause.Cause<Failure>): Option.Option<HookBlocked> =>
  Cause.findErrorOption(cause).pipe(
    Option.filter((error): error is Failure & HookBlocked => isHookBlocked(error)),
  );

/** Writes the reason a hook blocked to standard error, where Claude Code reads it. */
const reportBlocked = <Failure>(
  cause: Cause.Cause<Failure>,
): Effect.Effect<void, never, Stdio.Stdio> =>
  cause.pipe(
    blockedIn,
    Option.match({
      onNone: () => Effect.void,
      onSome: (blocked) => writeStderr(`${blocked.reason}\n`),
    }),
  );

/**
 * Runs a hook as a process main, turning a block into the exit code Claude Code expects.
 * @internal
 */
export const runHookWith =
  <Provided, LayerFailure>({
    serviceName,
    services,
  }: Readonly<{
    serviceName: string;
    services: Layer.Layer<Provided, LayerFailure, Platform>;
  }>): Run<Provided> =>
  (program) => {
    runMainWith({ serviceName, services })(program.pipe(Effect.tapCause(reportBlocked)));
  };

/**
 * Runs a hook as a process main with tracing.
 * @internal
 */
export const runHook = (serviceName: string): Run<never> =>
  runHookWith({ serviceName, services: Layer.empty });

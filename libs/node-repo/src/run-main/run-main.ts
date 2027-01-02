import { runMain } from "@effect/platform-node-shared/NodeRuntime";
import { Cause, Console, Effect, Layer, flow } from "effect";
import type { Config } from "effect";
import { Command } from "effect/cli";
import type { CliError } from "effect/cli";

import { flushUsage } from "#/usage/index.ts";

import { CommandName } from "./command-name.ts";
import { printFailure } from "./print-failure.ts";
import { profiled } from "./process-profile/index.ts";
import { withEnvironmentParent } from "./process-trace/index.ts";
import { servicesOf } from "./services.ts";
import type { Platform } from "./services.ts";

type Entry<Name extends string, Input, ContextInput, Failure> = Readonly<{
  command: Command.Command<Name, Input, ContextInput, Failure, Platform>;
}>;

const running = <const Name extends string, Input, ContextInput, Failure>(
  version: string,
  { command }: Entry<Name, Input, ContextInput, Failure>,
): Effect.Effect<void, CliError.CliError | Config.ConfigError | Failure> => {
  const { name } = command;
  const program = Command.run(command, { version }).pipe(
    Effect.withSpan(name),
    withEnvironmentParent,
    Effect.provideService(CommandName, name),
  );
  return servicesOf(name).pipe(
    Layer.build,
    Effect.flatMap((context) => profiled(name, context)),
    Effect.flatMap((context) => Effect.provideContext(program, context)),
    Effect.scoped,
    Effect.ensuring(flushUsage),
    Effect.tapCause((cause) => printFailure(name, cause)),
  );
};

const loaded = <const Name extends string, Input, ContextInput, Failure>(
  { version }: Readonly<{ version: string }>,
  entry:
    | Entry<Name, Input, ContextInput, Failure>
    | Promise<Entry<Name, Input, ContextInput, Failure>>,
): Effect.Effect<void, CliError.CliError | Config.ConfigError | Failure> =>
  Effect.promise(() => Promise.resolve(entry)).pipe(
    Effect.tapCause((cause) => cause.pipe(Cause.pretty, Console.error)),
    Effect.flatMap((given) => running(version, given)),
  );

/** @internal */
export const launch = flow(loaded, runMain({ disableErrorReporting: true }));

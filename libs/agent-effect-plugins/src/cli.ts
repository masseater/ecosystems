import manifest from "@r_masseater/agent-effect-plugins/package.json" with { type: "json" };
import { runMain } from "@r_masseater/node-repo/node-main";
import { Array as Arr, Console, Effect, Option, Path, Schema, pipe } from "effect";
import { Argument, Command } from "effect/cli";

import { findPlugins, planPlugin, writePlugin } from "#/define-plugin/index.ts";
import type { PluginSync } from "#/define-plugin/index.ts";

/** @hime5 agent-effect-plugins.cli.current-directory Directory searched for plugins when the command is given none. */
const CURRENT_DIRECTORY = ".";

const taggedError = Schema.TaggedError;

class StalePlugins extends taggedError<StalePlugins, { readonly brand: unique symbol }>()(
  "StalePlugins",
  { count: Schema.Finite },
) {}

/** @hime5 agent-effect-plugins.cli.directories-argument Positional arguments naming the directories to search for plugin definitions. */
const directories = Argument.String("directory").pipe(
  Argument.withDescription("Directory to look for plugins under (default: .)"),
  Argument.variadic(),
);

const plansIn = Effect.fn("plansIn")(function* plansIn(given: readonly string[]) {
  const path = yield* Path.Path;
  const roots = pipe(
    Option.liftPredicate(given, Arr.isReadonlyArrayNonEmpty),
    Option.getOrElse((): readonly string[] => [CURRENT_DIRECTORY]),
    Arr.map((directory) => path.resolve(directory)),
  );
  const found = yield* Effect.forEach(roots, findPlugins, { concurrency: 1 });
  return yield* Effect.forEach(Arr.dedupe(Arr.flatten(found)), planPlugin, { concurrency: 4 });
});

const linesOf = (plans: readonly PluginSync[], verb: string): readonly string[] =>
  pipe(
    plans,
    Arr.flatMap(({ directory, stale }) =>
      pipe(
        stale,
        Arr.map(({ path }) => `${verb} ${directory}/${path}`),
      ),
    ),
  );

const report = (plans: readonly PluginSync[], verb: string): Effect.Effect<readonly string[]> => {
  const lines = linesOf(plans, verb);
  return Effect.forEach(lines, (line) => Console.log(line), {
    concurrency: 1,
    discard: true,
  }).pipe(Effect.as(lines));
};

/** @hime5 agent-effect-plugins.cli.sync-command Subcommand that writes the generated files of every plugin definition. */
const sync = Command.make("sync", { directories }, ({ directories: given }) =>
  Effect.gen(function* syncPlugins() {
    const plans = yield* plansIn(given);
    yield* Effect.forEach(plans, writePlugin, { concurrency: 1, discard: true });
    yield* report(plans, "wrote");
  }),
).pipe(Command.withDescription("Write the generated files of every plugin.ts"));

/** @hime5 agent-effect-plugins.cli.check-command Subcommand that fails when a generated file no longer matches its plugin definition, for use in verify. */
const check = Command.make("check", { directories }, ({ directories: given }) =>
  Effect.gen(function* checkPlugins() {
    const plans = yield* plansIn(given);
    const stale = yield* report(plans, "stale");
    yield* Effect.when(
      StalePlugins.make({ count: stale.length }),
      Effect.succeed(Arr.isReadonlyArrayNonEmpty(stale)),
    );
  }),
).pipe(Command.withDescription("Fail when a generated file differs from its plugin.ts"));

/** @hime5 agent-effect-plugins.cli.root-command Root command of the agent-effect-plugins executable, grouping sync and check. */
const command = Command.make("agent-effect-plugins").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([sync, check]),
);

export const runCli = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("agent-effect-plugins"));
};

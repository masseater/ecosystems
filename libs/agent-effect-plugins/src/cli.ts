import manifest from "@r_masseater/agent-effect-plugins/package.json" with { type: "json" };
import { reportFindings } from "@r_masseater/node-repo/findings";
import { Array as Arr, Console, Effect, Option, Path, pipe } from "effect";
import { Argument, Command } from "effect/cli";

import { findPlugins, planPlugin, writePlugin } from "#/sync-plugin/index.ts";
import type { PluginSync } from "#/sync-plugin/index.ts";

/** @hime5 agent-effect-plugins.cli.current-directory */
const CURRENT_DIRECTORY = ".";

/** @hime5 agent-effect-plugins.cli.directories-argument */
const directories = Argument.String("directory").pipe(
  Argument.withDescription("Directory to look for plugins under (default: .)"),
  Argument.variadic(),
);

const plansIn = Effect.fn(function* plansIn(given: readonly string[]) {
  const path = yield* Path.Path;
  const roots = pipe(
    Option.liftPredicate(given, Arr.isReadonlyArrayNonEmpty),
    Option.getOrElse((): readonly string[] => [CURRENT_DIRECTORY]),
    Arr.map((directory) => path.resolve(directory)),
  );
  const found = yield* Effect.forEach(roots, findPlugins, { concurrency: 1 });
  return yield* Effect.forEach(Arr.dedupe(Arr.flatten(found)), planPlugin, { concurrency: 4 });
});

const filesOf = (plans: readonly PluginSync[]): readonly string[] =>
  pipe(
    plans,
    Arr.flatMap(({ directory, stale }) =>
      pipe(
        stale,
        Arr.map(({ path }) => `${directory}/${path}`),
      ),
    ),
  );

/** @hime5 agent-effect-plugins.cli.sync-command */
const sync = Command.make("sync", { directories }, ({ directories: given }) =>
  Effect.gen(function* syncPlugins() {
    const plans = yield* plansIn(given);
    yield* Effect.forEach(plans, writePlugin, { concurrency: 1, discard: true });
    yield* Effect.forEach(filesOf(plans), (file) => Console.log(`wrote ${file}`), {
      concurrency: 1,
      discard: true,
    });
  }),
).pipe(Command.withDescription("Write the generated files of every plugin.ts"));

/** @hime5 agent-effect-plugins.cli.check-command */
const check = Command.make("check", { directories }, ({ directories: given }) =>
  Effect.gen(function* checkPlugins() {
    const path = yield* Path.Path;
    const plans = yield* plansIn(given);
    const findings = pipe(
      filesOf(plans),
      Arr.map((file) => ({
        rule: "stale-plugin-file",
        file: path.relative(path.resolve(CURRENT_DIRECTORY), file),
        message: "This is not what plugin.ts describes. Run agent-effect-plugins sync.",
      })),
    );
    yield* reportFindings({ findings });
  }),
).pipe(Command.withDescription("Fail when a generated file differs from its plugin.ts"));

/**
 * @hime5 agent-effect-plugins.cli.root-command
 * @internal
 */
export const command = Command.make("agent-effect-plugins").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([sync, check]),
);

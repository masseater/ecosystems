import { runMain } from "@r_masseater/masseater-utils/node-main";
import manifest from "@r_masseater/mdlct/package.json" with { type: "json" };
import { Array as Arr, Boolean as Bool, Console, Effect, Path } from "effect";
import { Argument, Command } from "effect/cli";

import { checkRepository } from "#/features/check-skills/index.ts";
import type { Finding } from "#/features/check-skills/index.ts";

const lineOf = (finding: Finding): string =>
  `${finding.file}:${finding.line} ${finding.rule} ${finding.message}`;

const check = Effect.fn("check")(function* check(directory: string) {
  const path = yield* Path.Path;
  const findings = yield* checkRepository(path.resolve(directory));
  yield* Effect.forEach(findings, (finding) => Console.error(lineOf(finding)), {
    concurrency: 1,
    discard: true,
  });
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(findings), {
    onTrue: () => Effect.fail(`${findings.length} problem(s) in skills`),
    onFalse: () => Console.log("skills follow the mdlct dialect"),
  });
});

const checkCommand = Command.make(
  "check",
  {
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Repository to check (default: .)"),
      Argument.withDefault("."),
    ),
  },
  (input) => check(input.directory),
);

const command = Command.make("mdlct").pipe(Command.withSubcommands([checkCommand]));

/** @internal */
export const runCli = (): void => {
  runMain("mdlct")(Command.run(command, { version: manifest.version }));
};

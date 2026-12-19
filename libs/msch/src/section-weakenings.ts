import { allSimpleCommands, programOf } from "@r_masseater/node-repo/shell-commands";
import type { Program } from "@r_masseater/node-repo/shell-commands";
import {
  Array as Arr,
  Equivalence,
  Option,
  Predicate,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { listOf, sectionOf } from "./config-sections.ts";
import type { Expectations, FinalConfig, Section, Weakening } from "./config-sections.ts";
import { TOOL_NAME } from "./tool-name.ts";

/** @hime5 msch.section-weakenings.vite-plus */
const VITE_PLUS = "vp";

/** @hime5 msch.section-weakenings.exec */
const EXEC = "exec";

/** @hime5 msch.section-weakenings.task-subcommands */
const TASK_SUBCOMMANDS: ReadonlyMap<string, string> = new Map([
  [VITE_PLUS, "run"],
  [TOOL_NAME, "verify"],
]);

/** @hime5 msch.section-weakenings.option-prefix */
const OPTION_PREFIX = "-";

/** @hime5 msch.section-weakenings.after-subcommand */
const AFTER_SUBCOMMAND = 1;

const sameProgram =
  (left: Program) =>
  (right: Program): boolean =>
    left.name === right.name && Arr.makeEquivalence(Equivalence.String)(left.args, right.args);

const startsWith = (program: Program, word: string): boolean =>
  pipe(Arr.head(program.args), Option.contains(word));

const executed = (program: Program): Program => {
  if (program.name !== VITE_PLUS || !startsWith(program, EXEC)) {
    return program;
  }
  return pipe(
    programOf(Arr.drop(program.args, AFTER_SUBCOMMAND)),
    Option.map(executed),
    Option.getOrElse((): Program => program),
  );
};

const programsIn = (command: string): readonly Program[] =>
  pipe(
    allSimpleCommands(command),
    Arr.flatMap(({ words }) => Option.toArray(programOf(words))),
    Arr.map(executed),
  );

const taskOf = (program: Program): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(TASK_SUBCOMMANDS.get(program.name)),
    Option.filter((subcommand) => startsWith(program, subcommand)),
    Option.flatMap(() => Arr.get(program.args, AFTER_SUBCOMMAND)),
    Option.filter((task) => !Str.startsWith(OPTION_PREFIX)(task)),
  );

const tasksIn = (command: string): readonly string[] =>
  pipe(
    programsIn(command),
    Arr.flatMap((program) => Option.toArray(taskOf(program))),
  );

const tasksRunBy =
  (tasks: Section) =>
  (command: string): readonly string[] =>
    pipe(
      tasksIn(command),
      Arr.flatMap((task) => [
        task,
        ...pipe(listOf(sectionOf(tasks[task])["dependsOn"]), Arr.filter(Predicate.isString)),
      ]),
    );

const runsEvery = <Item>(wanted: readonly Item[], found: (item: Item) => boolean): boolean =>
  Arr.isReadonlyArrayNonEmpty(wanted) && pipe(wanted, Arr.every(found));

const covers =
  (tasks: Section) =>
  (built: string) =>
  (command: unknown): boolean => {
    if (!Predicate.isString(command)) {
      return false;
    }
    const programs = programsIn(command);
    const run = tasksRunBy(tasks)(command);
    return (
      runsEvery(programsIn(built), (program) => pipe(programs, Arr.some(sameProgram(program)))) ||
      runsEvery(tasksIn(built), (task) => Arr.contains(run, task))
    );
  };

const hookWeakenings = (config: FinalConfig, expected: Expectations): readonly Weakening[] => {
  const hooks = sectionOf(config.gitHooks);
  const tasks = sectionOf(sectionOf(config.run)["tasks"]);
  return pipe(
    Rec.toEntries(expected.gitHooks),
    Arr.flatMap(([hook, commands]) =>
      pipe(
        commands,
        Arr.filter((built) => !Arr.some(listOf(hooks[hook]), covers(tasks)(built))),
        Arr.map((built): Weakening => ({
          anchor: "gitHooks",
          message: `The ${hook} hook does not run \`${built}\`, which msch puts there. Add commands to a hook or wrap them, but keep the ones repositoryConfig builds.`,
        })),
      ),
    ),
  );
};

/** @internal */
export const sectionWeakenings = (
  config: FinalConfig,
  expected: Expectations,
): readonly Weakening[] => [...hookWeakenings(config, expected)];

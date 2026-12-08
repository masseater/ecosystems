import { Array as Arr, Record as Rec, String as Str, pipe } from "effect";
import type { UserConfig } from "vite-plus";

import type { UnitPaths } from "#/features/run-changed/index.ts";

export type Tasks = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>;

export type Task = Extract<Tasks[string], { readonly command: unknown }>;

export type TaskInputs = NonNullable<Extract<NonNullable<Task["cache"]>, object>["input"]>;

export interface PackageUnit {
  readonly directory: string;
  readonly unrelated: readonly string[];
}

export interface CompatUnits {
  readonly workspaces: readonly PackageUnit[];
  readonly inCi: boolean;
}

/** @hime5 msch.unit-tasks.untracked-env Environment variables that differ between machines and agents but must not invalidate cached check results. */
export const UNTRACKED_ENV = [
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_AI_GATEWAY_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLAUDECODE",
  "CLAUDE_CODE_REMOTE",
  "GITHUB_ACTIONS",
  "HTTPS_PROXY",
  "https_proxy",
  "NO_PROXY",
  "no_proxy",
  "SSL_CERT_FILE",
  "NODE_EXTRA_CA_CERTS",
];

/** @hime5 msch.unit-tasks.check-command Shell command that runs format, lint and type checks on the paths appended to it without stopping at the first error. */
export const CHECK =
  "TSRS_LINT_RUN_EXTERNAL_CODE=1 vp check --deny-warnings --continue-on-error --no-error-on-unmatched-pattern";

/** @hime5 msch.unit-tasks.entries-task Task that finds the deploy and site entries before the checks whose config lists them, so that loading the config reads one file instead of every source. */
export const ENTRIES_TASK = "entries";

/** @hime5 msch.unit-tasks.check-unit-prefix Prefix of the task that checks one unit, a workspace or the files outside every workspace, so that the task cache and the remote cache keep each unit's pass apart. */
const CHECK_UNIT = "check:";

/** @hime5 msch.unit-tasks.compat-command Shell command checking the publish compatibility of the workspace appended to it. */
const COMPAT = "msch publish compat";

/** @hime5 msch.unit-tasks.compat-unit-prefix Prefix of the task that checks the publish compatibility of one workspace, so that the compat jobs of CI fill the remote cache that a push reads. */
const COMPAT_UNIT = "compat:";

/** @hime5 msch.unit-tasks.tree-shaking-command Shell command checking that the package of the workspace appended to it tree-shakes for a consumer. */
const TREE_SHAKING = "msch tree-shaking";

/** @hime5 msch.unit-tasks.tree-shaking-unit-prefix Prefix of the task that checks the tree-shaking of one packed workspace, so that a pass on main skips the bundling in every session. */
const TREE_SHAKING_UNIT = "tree-shaking:";

/** @hime5 msch.unit-tasks.compat-root-inputs Root files that every compat task reads, since a change to the dependencies or the workspace list can break a package without touching its files. */
const COMPAT_ROOT_INPUTS = ["package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", ".npmrc"];

/** @hime5 msch.unit-tasks.quote Single quote that wraps a path in a shell command. */
const QUOTE = "'";

const quoted = (path: string): string =>
  `${QUOTE}${Str.replaceAll(QUOTE, `${QUOTE}\\${QUOTE}${QUOTE}`)(path)}${QUOTE}`;

const checkUnitsOf = (
  units: readonly UnitPaths[],
  run: (command: string) => string,
  inputs: Readonly<TaskInputs>,
): Tasks =>
  pipe(
    units,
    Arr.filter(({ paths }) => Arr.isReadonlyArrayNonEmpty(paths)),
    Arr.map(({ name, paths }): readonly [string, Task] => {
      const command = Arr.join([CHECK, ...pipe(paths, Arr.map(quoted))], " ");
      return [
        `${CHECK_UNIT}${name}`,
        {
          command: run(command),
          dependsOn: [ENTRIES_TASK],
          cache: { input: [...inputs], untrackedEnv: UNTRACKED_ENV },
        },
      ];
    }),
    Rec.fromEntries,
  );

/** @hime5 msch.unit-tasks.skill-links Exclusions of the agent skill links that the install makes, which loading the root config reads and no package build or bundle does, so a skill edit reruns no package task. */
const SKILL_LINKS = ["!.agents/skills/*/**", "!.claude/skills/*/**"];

const notUnder = (directory: string): string => `!${directory}/**`;

interface Chain {
  readonly prefix: string;
  readonly command: string;
  readonly after: string;
  readonly inputs: Readonly<TaskInputs>;
}

const chainedUnitsOf = (packages: readonly PackageUnit[], chain: Chain): Tasks => {
  const names = pipe(
    packages,
    Arr.map(({ directory }) => `${chain.prefix}${directory}`),
  );
  return pipe(
    Arr.zip(names, [chain.after, ...names]),
    Arr.zip(packages),
    Arr.map(([[name, before], { directory, unrelated }]): readonly [string, Task] => [
      name,
      {
        command: `${chain.command} ${quoted(directory)}`,
        dependsOn: [before],
        cache: {
          input: [...chain.inputs, ...SKILL_LINKS, ...pipe(unrelated, Arr.map(notUnder))],
          output: [],
          untrackedEnv: UNTRACKED_ENV,
        },
      },
    ]),
    Rec.fromEntries,
  );
};

const compatOf = ({ inCi }: CompatUnits, units: Tasks): Task => {
  if (inCi) {
    return { command: [], dependsOn: [] };
  }
  return { command: [], dependsOn: Rec.keys(units) };
};

export interface UnitOptions {
  readonly units: readonly UnitPaths[];
  readonly compat: CompatUnits;
  readonly treeShaking: readonly PackageUnit[];
  readonly run: (command: string) => string;
  readonly inputs: Readonly<TaskInputs>;
}

export interface UnitTasks {
  readonly units: Tasks;
  readonly check: Task;
  readonly compat: Task;
  readonly treeShaking: Task;
}

export const unitTasksOf = ({
  units,
  compat,
  treeShaking,
  run,
  inputs,
}: UnitOptions): UnitTasks => {
  const checkUnits = checkUnitsOf(units, run, inputs);
  const compatUnits = chainedUnitsOf(compat.workspaces, {
    prefix: COMPAT_UNIT,
    command: COMPAT,
    after: "msch",
    inputs: [...inputs, ...COMPAT_ROOT_INPUTS],
  });
  const treeShakingUnits = chainedUnitsOf(treeShaking, {
    prefix: TREE_SHAKING_UNIT,
    command: run(TREE_SHAKING),
    after: "msch",
    inputs,
  });
  return {
    units: { ...checkUnits, ...compatUnits, ...treeShakingUnits },
    check: { command: [], dependsOn: Rec.keys(checkUnits) },
    compat: compatOf(compat, compatUnits),
    treeShaking: { command: [], dependsOn: Rec.keys(treeShakingUnits) },
  };
};

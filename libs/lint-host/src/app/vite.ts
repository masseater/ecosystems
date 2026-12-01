import type { UserConfig } from "vite-plus";

export type Tasks = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>;

export type CacheInput =
  | string
  | { readonly pattern: string; readonly base: "workspace" }
  | { readonly auto: true };

export interface AddonBuildTask {
  readonly command: string;
  readonly cargoTest: string;
  readonly inputs: readonly CacheInput[];
  readonly locked: readonly CacheInput[];
  readonly untrackedEnv?: readonly string[];
  readonly buildAfter?: readonly string[];
}

export const addonTasks = ({
  command,
  cargoTest,
  inputs,
  locked,
  untrackedEnv = [],
  buildAfter = [],
}: AddonBuildTask): Tasks => ({
  "cargo-test": {
    command: cargoTest,
    cache: { input: [...inputs], output: [], untrackedEnv: [...untrackedEnv] },
  },
  native: {
    command,
    cache: {
      input: [...inputs, "package.json"],
      output: ["native/*.node"],
      untrackedEnv: [...untrackedEnv],
    },
  },
  build: {
    command: "vp pack",
    dependsOn: ["native", ...buildAfter, { task: "build", from: "dependencies" }],
    cache: { input: [...locked] },
  },
});

export const addonTest = (locked: readonly CacheInput[]): Tasks[string] => ({
  command: "vp test run",
  dependsOn: ["native", "cargo-test"],
  cache: { input: [...locked] },
});

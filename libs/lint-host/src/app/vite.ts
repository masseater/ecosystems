import type { UserConfig } from "vite-plus";

export type Tasks = NonNullable<NonNullable<UserConfig["run"]>["tasks"]>;

export type CacheInput =
  | string
  | { readonly pattern: string; readonly base: "workspace" }
  | { readonly auto: true };

export interface AddonBuildTask {
  readonly crate: string;
  readonly command: string;
  readonly inputs: readonly CacheInput[];
  readonly locked: readonly CacheInput[];
  readonly release?: boolean;
  readonly untrackedEnv?: readonly string[];
}

const cargoTestCommand = (crate: string, release: boolean): string => {
  if (release) {
    return `cargo test -p ${crate}-core --release --locked`;
  }
  return `cargo test -p ${crate}-core --locked`;
};

const cargoCheckCommand = (crate: string): string => {
  const crates = `-p ${crate}-core -p ${crate}-node`;
  return `cargo fmt ${crates} --check && cargo clippy ${crates} --all-targets --locked -- -D warnings`;
};

export const addonTasks = ({
  crate,
  command,
  inputs,
  locked,
  release = false,
  untrackedEnv = [],
}: AddonBuildTask): Tasks => ({
  cargo: {
    command: cargoCheckCommand(crate),
    cache: { input: [...inputs], output: [], untrackedEnv: [...untrackedEnv] },
  },
  "cargo-test": {
    command: cargoTestCommand(crate, release),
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
    dependsOn: ["native", { task: "build", from: "dependencies" }],
    cache: { input: [...locked] },
  },
});

export const addonTest = (locked: readonly CacheInput[]): Tasks[string] => ({
  command: "vp test run",
  dependsOn: ["native", "cargo-test"],
  cache: { input: [...locked] },
});

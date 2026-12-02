import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Effect, FileSystem, Path, Record as Rec, Schema, String as Str } from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { addonFileOf } from "#/shared/lib/target.ts";

const taggedError = Schema.TaggedError;

class AddonBuildFailed extends taggedError<AddonBuildFailed, { readonly brand: unique symbol }>()(
  "AddonBuildFailed",
  { message: Schema.String },
) {}

const LIBRARY: Readonly<Record<string, (name: string) => string>> = {
  linux: (name) => `lib${name}.so`,
  darwin: (name) => `lib${name}.dylib`,
  win32: (name) => `${name}.dll`,
};

const SUCCESS = 0;

interface Profile {
  readonly cargoArgs: readonly string[];
  readonly targetDir: string;
  readonly outputDir: string;
}

const DEV: Profile = { cargoArgs: [], targetDir: "debug", outputDir: "native" };
const RELEASE: Profile = {
  cargoArgs: ["--release"],
  targetDir: "release",
  outputDir: "native/release",
};

const PROFILES = { dev: DEV, release: RELEASE } as const;

export interface AddonBuild {
  readonly crate: string;
  readonly binary: string;
  readonly packageDir: string;
  readonly workspaceDir: string;
}

const cargo = Effect.fn("cargo")(function* cargo(
  crate: string,
  workspace: string,
  profile: Profile,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const exitCode = yield* spawner.exitCode(
    ChildProcess.make("cargo", ["build", ...profile.cargoArgs, "--locked", "-p", crate], {
      cwd: workspace,
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  const failure = AddonBuildFailed.make({ message: `cargo exited with ${String(exitCode)}` });
  yield* Effect.when(
    Effect.fail(failure),
    Effect.sync(() => Number(exitCode) !== SUCCESS),
  );
});

const build = Effect.fn("buildAddon")(function* build(options: AddonBuild, profile: Profile) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* Effect.fromOption(Rec.get(LIBRARY, process.platform)).pipe(
    Effect.mapError(() =>
      AddonBuildFailed.make({ message: `no native build for ${process.platform}` }),
    ),
  );
  yield* cargo(options.crate, options.workspaceDir, profile);
  const output = path.join(options.packageDir, profile.outputDir);
  yield* fileSystem.makeDirectory(output, { recursive: true });
  const built = library(Str.replaceAll("-", "_")(options.crate));
  yield* fileSystem.copyFile(
    path.join(options.workspaceDir, "target", profile.targetDir, built),
    path.join(output, addonFileOf(options.binary)),
  );
});

export const buildAddon = (options: AddonBuild): void => {
  const command = Command.make(
    `${options.binary}-build`,
    {
      profile: Flag.Literals("profile", ["dev", "release"]).pipe(
        Flag.withDescription(
          "dev builds the addon that the repository's checks and tests load, into native; release builds the optimised addon that is published, into native/release",
        ),
      ),
    },
    ({ profile }) => build(options, PROFILES[profile]),
  );
  runMain(`${options.binary}-build`)(Command.run(command, { version: "0.0.0" }));
};

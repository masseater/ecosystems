import { runMain } from "@r_masseater/node-repo/node-main";
import { Effect, FileSystem, Path, Record as Rec, Schema, String as Str } from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { addonFileOf } from "#/target.ts";

/** Base for the error raised when a native addon cannot be built. */
const taggedError = Schema.TaggedError;

class AddonBuildFailed extends taggedError<AddonBuildFailed, { readonly brand: unique symbol }>()(
  "AddonBuildFailed",
  { message: Schema.String },
) {}

/**
 * File name cargo gives a shared library on each platform.
 * @hime5 lint-host.build.library
 */
const LIBRARY: Readonly<Record<string, (name: string) => string>> = {
  linux: (name) => `lib${name}.so`,
  darwin: (name) => `lib${name}.dylib`,
  win32: (name) => `${name}.dll`,
};

/**
 * Exit code of a cargo run that worked.
 * @hime5 lint-host.build.success
 */
const SUCCESS = 0;

/** How a build runs cargo and where it puts the addon. */
interface Profile {
  readonly cargoArgs: readonly string[];
  readonly targetDir: string;
  readonly outputDir: string;
}

/**
 * Build that the repository's checks and tests load.
 * @hime5 lint-host.build.dev
 */
const DEV: Profile = { cargoArgs: [], targetDir: "debug", outputDir: "native" };

/**
 * Optimized build that is published.
 * @hime5 lint-host.build.release
 */
const RELEASE: Profile = {
  cargoArgs: ["--release"],
  targetDir: "release",
  outputDir: "native/release",
};

/**
 * Builds by the name the command takes.
 * @hime5 lint-host.build.profiles
 */
const PROFILES = { dev: DEV, release: RELEASE } as const;

/** Which crate to build into which package. */
export interface AddonBuild {
  readonly crate: string;
  readonly binary: string;
  readonly packageDir: string;
  readonly workspaceDir: string;
}

/** Builds a crate with cargo. */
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
  yield* failure.pipe(Effect.fail, Effect.when(Effect.sync(() => Number(exitCode) !== SUCCESS)));
});

/** Builds a native addon and copies it into the package. */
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

/** Runs the command that builds a linter's native addon. */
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
  command.pipe(Command.run({ version: "0.0.0" }), runMain(`${options.binary}-build`));
};

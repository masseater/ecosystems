import { runMain } from "@r_masseater/node-repo/node-main";
import { Effect, FileSystem, Path, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { assetOf, executableOf, suffixOf, targetOf } from "./target.ts";

/** Local alias of the Schema tagged error constructor used to declare the build failure. */
const taggedError = Schema.TaggedError;

/**
 * Rust package that cargo builds into the veltrion executable.
 * @hime5 veltrion.build-native.crate
 */
const CRATE = "veltrion";

/**
 * Exit code of a cargo run that finished without error.
 * @hime5 veltrion.build-native.success-code
 */
const SUCCESS = 0;

/**
 * File permissions given to the copied executable so it can run.
 * @hime5 veltrion.build-native.executable-mode
 */
const EXECUTABLE_MODE = 0o755;

class BuildFailed extends taggedError<BuildFailed, { readonly brand: unique symbol }>()(
  "BuildFailed",
  { message: Schema.String },
) {}

/** How one kind of build runs cargo and where it puts the result under what name. */
interface Mode {
  readonly cargoArgs: readonly string[];
  readonly profileDir: string;
  readonly outputDir: string;
  readonly nameOf: (target: string) => string;
}

/**
 * Build kinds: dev for local runs, release for the npm packages, and asset for GitHub Release
 * attachments.
 * @hime5 veltrion.build-native.modes
 */
const MODES = {
  dev: { cargoArgs: [], profileDir: "debug", outputDir: "native", nameOf: executableOf },
  release: {
    cargoArgs: ["--release"],
    profileDir: "release",
    outputDir: "native/release",
    nameOf: executableOf,
  },
  asset: {
    cargoArgs: ["--release"],
    profileDir: "release",
    outputDir: "release-assets",
    nameOf: assetOf,
  },
} as const satisfies Readonly<Record<string, Mode>>;

/** Folders of the npm package and of the cargo workspace that a native build uses. */
export interface NativeBuild {
  readonly packageDir: string;
  readonly workspaceDir: string;
}

/** Builds the crate with cargo in a given profile, failing when cargo exits with an error. */
const cargo = Effect.fn("veltrion.cargo")(function* cargo(workspaceDir: string, mode: Mode) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(
    ChildProcess.make("cargo", ["build", ...mode.cargoArgs, "--locked", "-p", CRATE], {
      cwd: workspaceDir,
      stdout: "inherit",
      stderr: "inherit",
    }),
  );
  yield* BuildFailed.make({ message: `cargo exited with ${String(code)}` }).pipe(
    Effect.fail,
    Effect.when(Effect.sync(() => Number(code) !== SUCCESS)),
  );
});

/**
 * Native target of the current machine, failing the build when veltrion supports none for it.
 * @hime5 veltrion.build-native.host-target
 */
const hostTarget = Effect.fromOption(targetOf(process.platform, process.arch)).pipe(
  Effect.mapError(() =>
    BuildFailed.make({ message: `no veltrion target for ${process.platform}-${process.arch}` }),
  ),
);

/**
 * Copies the executable cargo built into the package's output folder under the mode's name and
 * makes it runnable.
 */
const copyBuilt = Effect.fn("veltrion.copyBuilt")(function* copyBuilt(
  options: NativeBuild,
  mode: Mode,
  target: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const built = path.join(
    options.workspaceDir,
    "target",
    mode.profileDir,
    `${CRATE}${suffixOf(target)}`,
  );
  const output = path.join(options.packageDir, mode.outputDir);
  const copied = path.join(output, mode.nameOf(target));
  yield* fileSystem.makeDirectory(output, { recursive: true });
  yield* fileSystem.copyFile(built, copied);
  yield* fileSystem.chmod(copied, EXECUTABLE_MODE);
});

/** Builds the executable for the current machine and puts it where the mode wants it. */
const build = Effect.fn("veltrion.build")(function* build(options: NativeBuild, mode: Mode) {
  const target = yield* hostTarget;
  yield* cargo(options.workspaceDir, mode);
  yield* copyBuilt(options, mode, target);
});

/**
 * Command-line entry that builds the executable in the dev, release or asset mode chosen by flag.
 */
export const runBuildNative = (options: NativeBuild): void => {
  const command = Command.make(
    "veltrion-build",
    {
      mode: Flag.Literals("mode", ["dev", "release", "asset"]).pipe(
        Flag.withDescription(
          "dev builds the executable the launcher runs in this repository, into native; release builds the one msch publishes to npm, into native/release; asset builds the one attached to the GitHub Release, into release-assets",
        ),
      ),
    },
    ({ mode }) => build(options, MODES[mode]),
  );
  command.pipe(Command.run({ version: "0.0.0" }), runMain("veltrion-build"));
};

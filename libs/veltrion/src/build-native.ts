import { runMain } from "@r_masseater/node-repo/node-main";
import { Effect, FileSystem, Path, Schema } from "effect";
import { Command, Flag } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { assetOf, executableOf, suffixOf, targetOf } from "./target.ts";

const taggedError = Schema.TaggedError;

/** @hime5 veltrion.build-native.crate Rust package that cargo builds into the veltrion executable. */
const CRATE = "veltrion";

/** @hime5 veltrion.build-native.success-code Exit code of a cargo run that finished without error. */
const SUCCESS = 0;

/** @hime5 veltrion.build-native.executable-mode File permissions given to the copied executable so it can run. */
const EXECUTABLE_MODE = 0o755;

class BuildFailed extends taggedError<BuildFailed, { readonly brand: unique symbol }>()(
  "BuildFailed",
  { message: Schema.String },
) {}

interface Mode {
  readonly cargoArgs: readonly string[];
  readonly profileDir: string;
  readonly outputDir: string;
  readonly nameOf: (target: string) => string;
}

/** @hime5 veltrion.build-native.modes Build kinds: dev for local runs, release for the npm packages, and asset for GitHub Release attachments. */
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

export interface NativeBuild {
  readonly packageDir: string;
  readonly workspaceDir: string;
}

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

/** @hime5 veltrion.build-native.host-target Native target of the current machine, failing the build when veltrion supports none for it. */
const hostTarget = Effect.fromOption(targetOf(process.platform, process.arch)).pipe(
  Effect.mapError(() =>
    BuildFailed.make({ message: `no veltrion target for ${process.platform}-${process.arch}` }),
  ),
);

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

const build = Effect.fn("veltrion.build")(function* build(options: NativeBuild, mode: Mode) {
  const target = yield* hostTarget;
  yield* cargo(options.workspaceDir, mode);
  yield* copyBuilt(options, mode, target);
});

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

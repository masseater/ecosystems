import { run } from "@r_masseater/node-repo/process";
import { Effect, FileSystem, Path, Schema } from "effect";
import { Command, Flag } from "effect/cli";

import { assetOf, executableOf, suffixOf, targetOf } from "./target.ts";

const taggedError = Schema.TaggedError;

/** @hime5 veltrion.build-native.crate */
const CRATE = "veltrion";

/** @hime5 veltrion.build-native.package-directory */
const PACKAGE = `${import.meta.dirname}/..`;

/** @hime5 veltrion.build-native.workspace-directory */
const WORKSPACE = `${PACKAGE}/../..`;

/** @hime5 veltrion.build-native.executable-mode */
const EXECUTABLE_MODE = 0o755;

class BuildFailed extends taggedError<BuildFailed, { readonly brand: unique symbol }>()(
  "BuildFailed",
  { message: Schema.String },
) {}

/** @hime5 veltrion.build-native.mode */
interface Mode {
  readonly cargoArgs: readonly string[];
  readonly cargoEnv: Readonly<Record<string, string>>;
  readonly profileDir: string;
  readonly outputDir: string;
  readonly nameOf: (target: string) => string;
}

/** @hime5 veltrion.build-native.modes */
const MODES = {
  dev: {
    cargoArgs: [],
    cargoEnv: {},
    profileDir: "debug",
    outputDir: "native",
    nameOf: executableOf,
  },
  release: {
    cargoArgs: ["--release"],
    cargoEnv: { AWS_LC_SYS_NO_JITTER_ENTROPY: "1" },
    profileDir: "release",
    outputDir: "native/release",
    nameOf: executableOf,
  },
  asset: {
    cargoArgs: ["--release"],
    cargoEnv: { AWS_LC_SYS_NO_JITTER_ENTROPY: "1" },
    profileDir: "release",
    outputDir: "release-assets",
    nameOf: assetOf,
  },
} as const satisfies Readonly<Record<string, Mode>>;

/** @hime5 veltrion.build-native.host-target */
const hostTarget = Effect.fromOption(targetOf(process.platform, process.arch)).pipe(
  Effect.mapError(() =>
    BuildFailed.make({ message: `no veltrion target for ${process.platform}-${process.arch}` }),
  ),
);

const copyBuilt = Effect.fn(function* copyBuilt(mode: Mode, target: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const built = path.join(WORKSPACE, "target", mode.profileDir, `${CRATE}${suffixOf(target)}`);
  const output = path.join(PACKAGE, mode.outputDir);
  const copied = path.join(output, mode.nameOf(target));
  yield* fileSystem.makeDirectory(output, { recursive: true });
  yield* fileSystem.copyFile(built, copied);
  yield* fileSystem.chmod(copied, EXECUTABLE_MODE);
});

const build = Effect.fn(function* build(mode: Mode) {
  const target = yield* hostTarget;
  yield* run("cargo", ["build", ...mode.cargoArgs, "--locked", "-p", CRATE], {
    cwd: WORKSPACE,
    env: mode.cargoEnv,
    show: true,
  });
  yield* copyBuilt(mode, target);
});

/**
 * @hime5 veltrion.build-native.command
 * @internal
 */
export const command = Command.make(
  "veltrion-build",
  {
    mode: Flag.Literals("mode", ["dev", "release", "asset"]).pipe(
      Flag.withDescription(
        "dev builds the executable the launcher runs in this repository, into native; release builds the one msch publishes to npm, into native/release; asset builds the one attached to the GitHub Release, into release-assets",
      ),
    ),
  },
  ({ mode }) => build(MODES[mode]),
);

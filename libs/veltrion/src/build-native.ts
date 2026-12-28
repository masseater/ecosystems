import { run } from "@r_masseater/node-repo/process";
import { Array as Arr, Boolean as Bool, Effect, FileSystem, Path, Schema } from "effect";
import { Command, Flag } from "effect/cli";

import { assetOf, executableOf, suffixOf, targetOf } from "./target.ts";

const taggedError = Schema.TaggedError;

/** @hime5 veltrion.build-native.crate */
const CRATE = "veltrion";

/** @hime5 veltrion.build-native.tls-crate */
const TLS_CRATE = "veltrion-tls";

/** @hime5 veltrion.build-native.tls-library */
const TLS_LIBRARY = "libveltrion_tls.a";

/** @hime5 veltrion.build-native.blood-directory */
const BLOOD = "native/blood";

/** @hime5 veltrion.build-native.blood-targets */
const BLOOD_TARGETS: readonly string[] = ["darwin-arm64", "linux-x64-gnu"];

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
  readonly bloodProfile: string;
  readonly profileDir: string;
  readonly outputDir: string;
  readonly nameOf: (target: string) => string;
}

/** @hime5 veltrion.build-native.modes */
const MODES = {
  dev: {
    cargoArgs: [],
    cargoEnv: {},
    bloodProfile: "--dev",
    profileDir: "debug",
    outputDir: "native",
    nameOf: executableOf,
  },
  release: {
    cargoArgs: ["--release"],
    cargoEnv: { AWS_LC_SYS_NO_JITTER_ENTROPY: "1" },
    bloodProfile: "--release",
    profileDir: "release",
    outputDir: "native/release",
    nameOf: executableOf,
  },
  asset: {
    cargoArgs: ["--release"],
    cargoEnv: { AWS_LC_SYS_NO_JITTER_ENTROPY: "1" },
    bloodProfile: "--release",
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

const compile = Effect.fn(function* compile(mode: Mode, crate: string) {
  const args = ["build", ...mode.cargoArgs, "--locked", "-p", crate];
  yield* run("cargo", args, { cwd: WORKSPACE, env: mode.cargoEnv, show: true });
});

const buildRust = Effect.fn(function* buildRust(mode: Mode, target: string, output: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* compile(mode, CRATE);
  const built = path.join(WORKSPACE, "target", mode.profileDir, `${CRATE}${suffixOf(target)}`);
  yield* fileSystem.copyFile(built, output);
});

const buildBlood = Effect.fn(function* buildBlood(mode: Mode, output: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* compile(mode, TLS_CRATE);
  const source = path.join(PACKAGE, BLOOD);
  const libraries = path.join(source, "lib");
  yield* fileSystem.makeDirectory(libraries, { recursive: true });
  yield* fileSystem.copyFile(
    path.join(WORKSPACE, "target", mode.profileDir, TLS_LIBRARY),
    path.join(libraries, TLS_LIBRARY),
  );
  yield* run("blood", ["pkg", "fetch"], { cwd: source, show: true });
  yield* run("blood", ["build", mode.bloodProfile, "-o", output], { cwd: source, show: true });
});

const build = Effect.fn(function* build(mode: Mode) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = yield* hostTarget;
  const directory = path.resolve(PACKAGE, mode.outputDir);
  const output = path.join(directory, mode.nameOf(target));
  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* Bool.match(Arr.contains(BLOOD_TARGETS, target), {
    onTrue: () => buildBlood(mode, output),
    onFalse: () => buildRust(mode, target, output),
  });
  yield* fileSystem.chmod(output, EXECUTABLE_MODE);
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

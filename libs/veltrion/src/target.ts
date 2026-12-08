import type { Option } from "effect";
import { Boolean as Bool, Record as Rec, String as Str } from "effect";

/**
 * Maps Node.js platform and architecture pairs to the native targets veltrion ships executables
 * for.
 * @hime5 veltrion.target.targets
 */
const TARGETS: Readonly<Record<string, string>> = {
  "darwin-arm64": "darwin-arm64",
  "linux-x64": "linux-x64-gnu",
  "win32-x64": "win32-x64-msvc",
};

/**
 * Prefix of Windows targets, whose executables need a file extension.
 * @hime5 veltrion.target.windows-prefix
 */
const WINDOWS = "win32-";

/**
 * File extension of Windows executables.
 * @hime5 veltrion.target.exe-extension
 */
const EXE = ".exe";

/**
 * Platform and architecture pairs veltrion runs on, listed when a machine is unsupported.
 * @hime5 veltrion.target.supported
 */
export const SUPPORTED: readonly string[] = Rec.keys(TARGETS);

/** Finds the native target for a platform and architecture, if veltrion supports it. */
export const targetOf = (platform: string, arch: string): Option.Option<string> =>
  Rec.get(TARGETS, `${platform}-${arch}`);

/** Gives the executable file extension a target needs, empty outside Windows. */
export const suffixOf = (target: string): string =>
  Bool.match(Str.startsWith(WINDOWS)(target), { onTrue: () => EXE, onFalse: () => "" });

/** File name of the executable inside a published platform package. */
export const executableOf = (target: string): string => `veltrion.${target}${suffixOf(target)}`;

/** File name of the executable attached to a GitHub Release. */
export const assetOf = (target: string): string => `veltrion-${target}${suffixOf(target)}`;

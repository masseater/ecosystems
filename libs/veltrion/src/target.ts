import type { Option } from "effect";
import { Boolean as Bool, Record as Rec, String as Str } from "effect";

/** @hime5 veltrion.target.targets */
const TARGETS: Readonly<Record<string, string>> = {
  "darwin-arm64": "darwin-arm64",
  "linux-x64": "linux-x64-gnu",
  "win32-x64": "win32-x64-msvc",
};

/** @hime5 veltrion.target.windows-prefix */
const WINDOWS = "win32-";

/** @hime5 veltrion.target.exe-extension */
const EXE = ".exe";

/** @hime5 veltrion.target.supported */
export const SUPPORTED: readonly string[] = Rec.keys(TARGETS);

export const targetOf = (platform: string, arch: string): Option.Option<string> =>
  Rec.get(TARGETS, `${platform}-${arch}`);

export const suffixOf = (target: string): string =>
  Bool.match(Str.startsWith(WINDOWS)(target), { onTrue: () => EXE, onFalse: () => "" });

export const executableOf = (target: string): string => `veltrion.${target}${suffixOf(target)}`;

export const assetOf = (target: string): string => `veltrion-${target}${suffixOf(target)}`;

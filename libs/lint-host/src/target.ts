import { Match } from "effect";

/** Finds the ABI suffix of native builds for a platform. */
const abiOf = (platform: string): string =>
  Match.value(platform).pipe(
    Match.when("linux", () => "-gnu"),
    Match.when("win32", () => "-msvc"),
    Match.orElse(() => ""),
  );

/**
 * Name of the platform native addons are built for, as in their file names.
 * @hime5 lint-host.target.platform-target
 */
export const platformTarget = `${process.platform}-${process.arch}${abiOf(process.platform)}`;

/** Names the native addon file of a binary for this platform. */
export const addonFileOf = (binary: string): string => `${binary}.${platformTarget}.node`;

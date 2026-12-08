import { exposes, loadAddon } from "@r_masseater/lint-host";
import type { Effect } from "effect";

import { failedWith } from "#/errors.ts";
import type { Fu4Error } from "#/errors.ts";

export { CONCRETE, FLAG, NONE, SEMANTIC, sourceView } from "./source.ts";
export type { SourceView } from "./source.ts";

/** One file the native parser read, with its encoded syntax trees when it could parse it. */
export interface ParsedFile {
  readonly path: string;
  readonly source?: Uint8Array;
}

/**
 * Functions the Rust addon of fu4 exports for parsing files and text and reading the repository.
 */
export interface Native {
  readonly parsePaths: (
    root: string,
    paths: readonly string[],
    options: { readonly traceparent: string | undefined },
  ) => readonly ParsedFile[];
  readonly parseText: (text: string) => Uint8Array;
  readonly parseScript: (language: string, text: string) => Uint8Array;
  readonly readText: (root: string, path: string) => string | null;
  readonly pathExists: (root: string, path: string) => boolean;
  readonly flushTelemetry: () => Promise<void>;
}

/**
 * Exports a loaded module must have to count as the fu4 native addon.
 * @hime5 fu4.native.native-functions
 */
const NATIVE_FUNCTIONS = [
  "parsePaths",
  "parseText",
  "parseScript",
  "readText",
  "pathExists",
  "flushTelemetry",
] as const;

/** Recognizes the fu4 native addon among loaded modules. */
const isNative = exposes<Native>(NATIVE_FUNCTIONS);

/**
 * Loads the fu4 native addon for this platform, failing with a fu4 error when it cannot.
 * @hime5 fu4.native.addon
 */
export const native: Effect.Effect<Native, Fu4Error> = loadAddon({
  packageName: "@r_masseater/fu4",
  binary: "fu4",
  from: import.meta.url,
  isAddon: isNative,
  failWith: failedWith,
});

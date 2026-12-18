import { exposes, loadAddon } from "@r_masseater/lint-host";
import type { Effect } from "effect";

import { failedWith } from "#/errors.ts";
import type { Fu4Error } from "#/errors.ts";

export { CONCRETE, FLAG, NONE, SEMANTIC, sourceView } from "./source.ts";
export type { SourceView } from "./source.ts";

/** @hime5 fu4.native.parsed-file */
export interface ParsedFile {
  readonly path: string;
  readonly source?: Uint8Array;
}

/** @hime5 fu4.native.cache-lookup-request */
export interface CacheLookupRequest {
  readonly path: string;
  readonly config: string;
}

/** @hime5 fu4.native.cache-lookup-input */
export interface CacheLookupInput {
  readonly cacheDir: string;
  readonly root: string;
  readonly buildDigest: string;
  readonly requests: readonly CacheLookupRequest[];
  readonly traceparent: string | undefined;
}

/** @hime5 fu4.native.cache-lookup-result */
export interface CacheLookupResult {
  readonly key?: string;
  readonly diagnosticsJson?: string;
}

/** @hime5 fu4.native.cache-dependency-input */
export interface CacheDependencyInput {
  readonly path: string;
  readonly kind: "exists" | "read";
  readonly present: boolean;
  readonly hash?: string;
}

/** @hime5 fu4.native.cache-store-entry */
export interface CacheStoreEntry {
  readonly key: string;
  readonly diagnosticsJson: string;
  readonly dependencies: readonly CacheDependencyInput[];
}

/** @hime5 fu4.native.cache-store-input */
export interface CacheStoreInput {
  readonly cacheDir: string;
  readonly entries: readonly CacheStoreEntry[];
  readonly traceparent: string | undefined;
}

/** @hime5 fu4.native.native */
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
  readonly buildDigest: (codeDir: string) => string;
  readonly blake3Hex: (text: string) => string;
  readonly lookupCache: (input: CacheLookupInput) => readonly CacheLookupResult[];
  readonly storeCache: (input: CacheStoreInput) => void;
  readonly flushTelemetry: () => Promise<void>;
}

/** @hime5 fu4.native.native-functions */
const NATIVE_FUNCTIONS = [
  "parsePaths",
  "parseText",
  "parseScript",
  "readText",
  "pathExists",
  "buildDigest",
  "blake3Hex",
  "lookupCache",
  "storeCache",
  "flushTelemetry",
] as const;

const isNative = exposes<Native>(NATIVE_FUNCTIONS);

/** @hime5 fu4.native.addon */
export const native: Effect.Effect<Native, Fu4Error> = loadAddon({
  packageName: "@r_masseater/fu4",
  binary: "fu4",
  from: import.meta.url,
  isAddon: isNative,
  failWith: failedWith,
});

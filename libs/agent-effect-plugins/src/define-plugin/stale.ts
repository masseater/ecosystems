import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { PluginFile } from "./plugin-file.ts";

/**
 * npm scope prefix removed from a package name to get the plugin name.
 * @hime5 agent-effect-plugins.stale.scope-prefix
 */
const SCOPE = /^@[^/]+\//u;

/** Plugin name derived from a package name without its npm scope. */
export const pluginNameOf = (packageName: string): string => Str.replace(SCOPE, "")(packageName);

/** Keeps the generated files whose text differs from what is on disk or that do not exist yet. */
export const staleFiles = (
  files: readonly PluginFile[],
  current: (path: string) => Option.Option<string>,
): readonly PluginFile[] =>
  pipe(
    files,
    Arr.filter(({ path, text }) => !Option.contains(current(path), text)),
  );

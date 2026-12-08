import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.stale.scope-prefix npm scope prefix removed from a package name to get the plugin name. */
const SCOPE = /^@[^/]+\//u;

export const pluginNameOf = (packageName: string): string => Str.replace(SCOPE, "")(packageName);

export const staleFiles = (
  files: readonly PluginFile[],
  current: (path: string) => Option.Option<string>,
): readonly PluginFile[] =>
  pipe(
    files,
    Arr.filter(({ path, text }) => !Option.contains(current(path), text)),
  );

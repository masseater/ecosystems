import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { PluginFile } from "./plugin-file.ts";

/** @hime5 agent-effect-plugins.stale.scope-prefix */
const SCOPE_PREFIX = "@";

/** @hime5 agent-effect-plugins.stale.scope-separator */
const SCOPE_SEPARATOR = "/";

export const pluginNameOf = (packageName: string): string => {
  if (!Str.startsWith(SCOPE_PREFIX)(packageName)) {
    return packageName;
  }
  return Option.match(Str.indexOf(SCOPE_SEPARATOR)(packageName), {
    onNone: () => packageName,
    onSome: (slash) => {
      if (slash > SCOPE_PREFIX.length) {
        return Str.slice(slash + SCOPE_SEPARATOR.length)(packageName);
      }
      return packageName;
    },
  });
};

export const staleFiles = (
  files: readonly PluginFile[],
  current: (path: string) => Option.Option<string>,
): readonly PluginFile[] =>
  pipe(
    files,
    Arr.filter(({ path, text }) => !Option.contains(current(path), text)),
  );

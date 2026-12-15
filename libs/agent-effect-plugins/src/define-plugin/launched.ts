import { Array as Arr, Option, Order, Record as Rec, Schema, String as Str, pipe } from "effect";

import { INSTALL_DEPS_FILE } from "./install-deps.ts";
import { HooksFileSchema } from "./manifest.ts";

/** @hime5 agent-effect-plugins.launched.hooks-directory */
const HOOKS_DIRECTORY = "hooks";

/** @hime5 agent-effect-plugins.launched.script-argument */
const SCRIPT_ARGUMENT = 1;

/** @hime5 agent-effect-plugins.launched.server-schema */
const ServerSchema = Schema.Struct({ args: Schema.String.pipe(Schema.Array, Schema.optionalKey) });

/** @hime5 agent-effect-plugins.launched.manifest-schema */
const LaunchingManifestSchema = Schema.Struct({
  mcpServers: Schema.Record(Schema.String, ServerSchema).pipe(Schema.optionalKey),
});

const decodeHooks = Schema.decodeUnknownOption(HooksFileSchema);

const decodeManifest = Schema.decodeUnknownOption(LaunchingManifestSchema);

const stepInto = (parts: readonly string[], part: string): readonly string[] => {
  if (part === "..") {
    return Arr.dropRight(parts, SCRIPT_ARGUMENT);
  }
  if (part === "." || part === "") {
    return parts;
  }
  return [...parts, part];
};

const inHooks = (script: string): string => {
  let parts: readonly string[] = [HOOKS_DIRECTORY];
  for (const part of Str.split(script, "/")) {
    parts = stepInto(parts, part);
  }
  return Arr.join(parts, "/");
};

const scriptOf = (args: readonly string[]): Option.Option<string> =>
  pipe(
    Arr.head(args),
    Option.filter(Str.endsWith(`/${INSTALL_DEPS_FILE}`)),
    Option.flatMap(() => Arr.get(args, SCRIPT_ARGUMENT)),
    Option.map(inHooks),
  );

const hookScripts = (hooks: unknown): readonly string[] =>
  pipe(
    decodeHooks(hooks),
    Option.map((file) => [
      ...pipe(file.modules ?? [], Arr.map(inHooks)),
      ...pipe(
        Rec.values(file.hooks),
        Arr.flatten,
        Arr.flatMap((group) => group.hooks),
        Arr.map(({ args }) => scriptOf(args)),
        Arr.getSomes,
      ),
    ]),
    Option.getOrElse((): readonly string[] => []),
  );

const serverScripts = (manifest: unknown): readonly string[] =>
  pipe(
    decodeManifest(manifest),
    Option.flatMap(({ mcpServers }) => Option.fromNullishOr(mcpServers)),
    Option.map((servers) =>
      pipe(
        Rec.values(servers),
        Arr.map(({ args }) => scriptOf(args ?? [])),
        Arr.getSomes,
      ),
    ),
    Option.getOrElse((): readonly string[] => []),
  );

export const launchedScripts = (hooks: unknown, manifest: unknown): readonly string[] =>
  Arr.sort(Arr.dedupe([...hookScripts(hooks), ...serverScripts(manifest)]), Order.String);

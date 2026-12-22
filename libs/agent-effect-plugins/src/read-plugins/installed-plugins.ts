import { homedir } from "node:os";

import { Array as Arr, Effect, FileSystem, Path, Record as Rec, Schema, pipe } from "effect";

/** @hime5 agent-effect-plugins.installed-plugins.installed-entry */
const InstalledEntry = Schema.Struct({
  installPath: Schema.String,
  version: Schema.Unknown,
  gitCommitSha: Schema.Unknown,
});

/** @hime5 agent-effect-plugins.installed-plugins.installed-plugins */
const InstalledPlugins = Schema.Struct({
  plugins: Schema.Record(Schema.String, Schema.Array(InstalledEntry)),
});

const decodeInstalled = Schema.decodeUnknownEffect(Schema.fromJsonString(InstalledPlugins));

/** @hime5 agent-effect-plugins.installed-plugins.installed-plugin */
interface InstalledPlugin {
  readonly id: string;
  readonly installPath: string;
  readonly version: unknown;
  readonly sha: unknown;
}

const flattened = (installed: typeof InstalledPlugins.Type): readonly InstalledPlugin[] =>
  pipe(
    Rec.toEntries(installed.plugins),
    Arr.flatMap(([id, entries]) =>
      pipe(
        entries,
        Arr.map((entry) => ({
          id,
          installPath: entry.installPath,
          version: entry.version,
          sha: entry.gitCommitSha,
        })),
      ),
    ),
  );

/** @internal */
export const installedPluginsIn = Effect.fn(function* installedPluginsIn(home: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  return yield* fs.readFileString(file).pipe(
    Effect.flatMap(decodeInstalled),
    Effect.map(flattened),
    Effect.orElseSucceed((): readonly InstalledPlugin[] => []),
  );
});

/** @stability unstable */
export const installedPlugins: Effect.Effect<
  readonly InstalledPlugin[],
  never,
  FileSystem.FileSystem | Path.Path
> = Effect.suspend(() => installedPluginsIn(homedir()));

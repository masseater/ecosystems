import { Array as Arr, Effect, FileSystem, Path, Record as Rec, Schema, pipe } from "effect";

/** @hime5 node-repo.installed-plugins.installed-entry */
const InstalledEntry = Schema.Struct({
  installPath: Schema.String,
  version: Schema.Unknown,
  gitCommitSha: Schema.Unknown,
});

/** @hime5 node-repo.installed-plugins.installed-plugins */
const InstalledPlugins = Schema.Struct({
  plugins: Schema.Record(Schema.String, Schema.Array(InstalledEntry)),
});

const decodeInstalled = Schema.decodeUnknownEffect(Schema.fromJsonString(InstalledPlugins));

/** @hime5 node-repo.installed-plugins.installed-plugin */
export interface InstalledPlugin {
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
export const installedPlugins = Effect.fn("installedPlugins")(function* installedPlugins(
  home: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = path.join(home, ".claude", "plugins", "installed_plugins.json");
  return yield* fs.readFileString(file).pipe(
    Effect.flatMap(decodeInstalled),
    Effect.map(flattened),
    Effect.orElseSucceed((): readonly InstalledPlugin[] => []),
  );
});

import { Array as Arr, Effect, FileSystem, Path, Record as Rec, Schema, pipe } from "effect";

/** Shape of one installed copy of a Claude Code plugin. */
const InstalledEntry = Schema.Struct({
  installPath: Schema.String,
  version: Schema.Unknown,
  gitCommitSha: Schema.Unknown,
});

/** Shape of the file where Claude Code records its installed plugins. */
const InstalledPlugins = Schema.Struct({
  plugins: Schema.Record(Schema.String, Schema.Array(InstalledEntry)),
});

/** Reads the installed plugins file. */
const decodeInstalled = Schema.decodeUnknownEffect(Schema.fromJsonString(InstalledPlugins));

/** An installed Claude Code plugin with where it lives and which version or commit it is. */
export interface InstalledPlugin {
  readonly id: string;
  readonly installPath: string;
  readonly version: unknown;
  readonly sha: unknown;
}

/** Lists every installed copy of every plugin. */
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

/**
 * Reads the Claude Code plugins installed for a user.
 * @internal
 */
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

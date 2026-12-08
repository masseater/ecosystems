import { Effect, FileSystem, Schema } from "effect";

/** Decodes the name and version from the app's package.json text. */
const Manifest = Schema.fromJsonString(
  Schema.Struct({ name: Schema.String, version: Schema.String }),
);

/**
 * Reads the app's name and version from package.json in the working directory, which name its
 * release feed and environment.
 * @internal
 * @hime5 desktop-shell.publish-updates.manifest
 */
export const manifest = Effect.gen(function* manifest() {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString("package.json");
  return yield* Schema.decodeEffect(Manifest)(text);
});

/**
 * Tag of the GitHub release that holds the updater feed for an app.
 * @internal
 */
export const feedOf = (name: string): string => `${name}-updater`;

/**
 * Name of the GitHub environment that keeps an app's updater signing key.
 * @internal
 */
export const environmentOf = (name: string): string => `${name}-release`;

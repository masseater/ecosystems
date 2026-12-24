import { Effect, FileSystem, Schema } from "effect";

/** @hime5 desktop-shell.publish-updates.manifest-schema */
const ManifestSchema = Schema.Struct({ name: Schema.String, version: Schema.String });

/** @internal */
export type Manifest = typeof ManifestSchema.Type;

/** @hime5 desktop-shell.publish-updates.manifest-json */
const ManifestJson = Schema.fromJsonString(ManifestSchema);

/**
 * @hime5 desktop-shell.publish-updates.manifest
 * @internal
 */
export const manifest = Effect.gen(function* manifest() {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString("package.json");
  return yield* Schema.decodeEffect(ManifestJson)(text);
});

/** @internal */
export const feedOf = (name: string): string => `${name}-updater`;

/** @internal */
export const environmentOf = (name: string): string => `${name}-release`;

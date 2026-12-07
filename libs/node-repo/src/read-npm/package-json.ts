import NpmPackageJson from "@npmcli/package-json";
import { Effect, Option, Schema } from "effect";

import { PackageJsonSchema, VersionedPackageJsonSchema } from "#/package-json/index.ts";
import type { PackageJson, VersionedPackageJson } from "#/package-json/index.ts";

import { PackageJsonUnreadable } from "./unreadable.ts";

/** Turns a failure to read a manifest into an error that names the path. */
const unreadable =
  (path: string) =>
  (cause: unknown): PackageJsonUnreadable =>
    PackageJsonUnreadable.make({ path, reason: String(cause) });

/** Parses manifest text the way npm does. */
const contentOf = (text: string): unknown => new NpmPackageJson().fromJSON(text).content;

/** Reads a parsed manifest as the tools see it. */
const decodeContent = Schema.decodeUnknownOption(PackageJsonSchema);

/** Reads a parsed manifest that must have a name and a version. */
const decodeVersionedContent = Schema.decodeUnknownOption(VersionedPackageJsonSchema);

/** Shape of a manifest as plain JSON fields, keeping every field. */
const RawPackageJson = Schema.Record(Schema.String, Schema.Json);

/** Every field of a manifest as plain JSON. */
export type PackageJsonFields = typeof RawPackageJson.Type;

/** Reads manifest text the way npm does. */
export const decodePackageJson = (text: string): Option.Option<PackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeContent);

/** Reads manifest text that must have a name and a version. */
export const decodeVersionedPackageJson = (text: string): Option.Option<VersionedPackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeVersionedContent);

/** Checks a parsed manifest against a schema, naming the path on failure. */
const decodedAs =
  <Manifest>(schema: Schema.Codec<Manifest>, path: string) =>
  (content: unknown): Effect.Effect<Manifest, PackageJsonUnreadable> =>
    Schema.decodeUnknownEffect(schema)(content).pipe(Effect.mapError(unreadable(path)));

/** Loads the manifest of a directory with npm's own reader. */
const loaded = (directory: string): Effect.Effect<NpmPackageJson, PackageJsonUnreadable> =>
  Effect.tryPromise({ try: () => NpmPackageJson.load(directory), catch: unreadable(directory) });

/** Reads the manifest of a directory and checks it against a schema. */
const readAs =
  <Manifest>(schema: Schema.Codec<Manifest>) =>
  (directory: string): Effect.Effect<Manifest, PackageJsonUnreadable> =>
    loaded(directory).pipe(Effect.flatMap(({ content }) => decodedAs(schema, directory)(content)));

/** Reads the manifest of a directory. */
export const readPackageJson: (
  directory: string,
) => Effect.Effect<PackageJson, PackageJsonUnreadable> = readAs(PackageJsonSchema);

/** Reads the manifest of a directory, which must have a name and a version. */
export const readVersionedPackageJson: (
  directory: string,
) => Effect.Effect<VersionedPackageJson, PackageJsonUnreadable> = readAs(
  VersionedPackageJsonSchema,
);

/** Reads every field of the manifest of a directory. */
export const readRawPackageJson: (
  directory: string,
) => Effect.Effect<PackageJsonFields, PackageJsonUnreadable> = readAs(RawPackageJson);

/** Changes fields of a manifest and saves it with npm's formatting. */
export const updatePackageJson = Effect.fn("updatePackageJson")(function* updatePackageJson(
  directory: string,
  fields: PackageJsonFields,
) {
  const manifest = yield* loaded(directory);
  yield* Effect.tryPromise({
    try: () => manifest.update({ ...fields }).save(),
    catch: unreadable(directory),
  });
});

/** Creates a manifest with the given fields. */
export const writePackageJson = Effect.fn("writePackageJson")(function* writePackageJson(
  directory: string,
  fields: PackageJsonFields,
) {
  const created = yield* Effect.tryPromise({
    try: () => NpmPackageJson.create(directory, { data: { ...fields } }),
    catch: unreadable(directory),
  });
  yield* Effect.tryPromise({ try: () => created.save(), catch: unreadable(directory) });
});

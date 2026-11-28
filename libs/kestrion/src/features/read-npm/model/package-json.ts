import NpmPackageJson from "@npmcli/package-json";
import { Effect, Option, Schema } from "effect";

import { PackageJsonSchema, VersionedPackageJsonSchema } from "#/entities/package-json/index.ts";
import type { PackageJson, VersionedPackageJson } from "#/entities/package-json/index.ts";

import { PackageJsonUnreadable } from "./unreadable.ts";

const TEXT = "<text>";

const unreadable =
  (path: string) =>
  (cause: unknown): PackageJsonUnreadable =>
    PackageJsonUnreadable.make({ path, reason: String(cause) });

const contentOf = (text: string): unknown => new NpmPackageJson().fromJSON(text).content;

const decodeContent = Schema.decodeUnknownOption(PackageJsonSchema);

const decodeVersionedContent = Schema.decodeUnknownOption(VersionedPackageJsonSchema);

const RawPackageJson = Schema.Record(Schema.String, Schema.Json);

export type PackageJsonFields = typeof RawPackageJson.Type;

export const decodePackageJson = (text: string): Option.Option<PackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeContent);

export const decodeVersionedPackageJson = (text: string): Option.Option<VersionedPackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeVersionedContent);

const decodedAs =
  <Manifest>(schema: Schema.Codec<Manifest>, path: string) =>
  (content: unknown): Effect.Effect<Manifest, PackageJsonUnreadable> =>
    Schema.decodeUnknownEffect(schema)(content).pipe(Effect.mapError(unreadable(path)));

export const parsePackageJson = (text: string): Effect.Effect<PackageJson, PackageJsonUnreadable> =>
  Effect.try({ try: () => contentOf(text), catch: unreadable(TEXT) }).pipe(
    Effect.flatMap(decodedAs(PackageJsonSchema, TEXT)),
  );

const loaded = (directory: string): Effect.Effect<NpmPackageJson, PackageJsonUnreadable> =>
  Effect.tryPromise({ try: () => NpmPackageJson.load(directory), catch: unreadable(directory) });

export const readPackageJson = (
  directory: string,
): Effect.Effect<PackageJson, PackageJsonUnreadable> =>
  loaded(directory).pipe(
    Effect.flatMap(({ content }) => decodedAs(PackageJsonSchema, directory)(content)),
  );

export const readVersionedPackageJson = (
  directory: string,
): Effect.Effect<VersionedPackageJson, PackageJsonUnreadable> =>
  loaded(directory).pipe(
    Effect.flatMap(({ content }) => decodedAs(VersionedPackageJsonSchema, directory)(content)),
  );

export const readRawPackageJson = (
  directory: string,
): Effect.Effect<PackageJsonFields, PackageJsonUnreadable> =>
  loaded(directory).pipe(
    Effect.flatMap(({ content }) => decodedAs(RawPackageJson, directory)(content)),
  );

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

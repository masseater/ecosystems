import NpmPackageJson from "@npmcli/package-json";
import { Effect, Option, Predicate, Schema } from "effect";

import { oneChangeAtATime } from "#/one-change-at-a-time.ts";
import { PackageJsonSchema, VersionedPackageJsonSchema } from "#/package-json/index.ts";
import type { PackageJson, VersionedPackageJson } from "#/package-json/index.ts";

import { asNpmReads } from "./as-npm-reads.ts";
import { PackageJsonUnreadable } from "./unreadable.ts";

const unreadable =
  (path: string) =>
  (cause: unknown): PackageJsonUnreadable =>
    PackageJsonUnreadable.make({ path, reason: String(cause) });

const contentOf = (text: string): unknown =>
  asNpmReads(new NpmPackageJson().fromJSON(text).content);

const decodeContent = Schema.decodeUnknownOption(PackageJsonSchema);

const decodeVersionedContent = Schema.decodeUnknownOption(VersionedPackageJsonSchema);

/** @hime5 pnpm-files.read-npm.raw-package-json */
const RawPackageJson = Schema.Record(Schema.String, Schema.Json);

export type PackageJsonFields = typeof RawPackageJson.Type;

/** @hime5 pnpm-files.read-npm.package-json-change */
type PackageJsonChange = PackageJsonFields | ((current: PackageJson) => PackageJsonFields);

export const decodePackageJson = (text: string): Option.Option<PackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeContent);

export const decodeVersionedPackageJson = (text: string): Option.Option<VersionedPackageJson> =>
  Option.flatMap(Option.liftThrowable(contentOf)(text), decodeVersionedContent);

const decodedAs =
  <Manifest>(schema: Schema.Codec<Manifest>, path: string) =>
  (content: unknown): Effect.Effect<Manifest, PackageJsonUnreadable> =>
    Schema.decodeUnknownEffect(schema)(content).pipe(Effect.mapError(unreadable(path)));

const loaded = (directory: string): Effect.Effect<NpmPackageJson, PackageJsonUnreadable> =>
  Effect.tryPromise({ try: () => NpmPackageJson.load(directory), catch: unreadable(directory) });

const readAs =
  <Manifest>(schema: Schema.Codec<Manifest>) =>
  (directory: string): Effect.Effect<Manifest, PackageJsonUnreadable> =>
    loaded(directory).pipe(
      Effect.flatMap(({ content }) => decodedAs(schema, directory)(asNpmReads(content))),
    );

export const readPackageJson: (
  directory: string,
) => Effect.Effect<PackageJson, PackageJsonUnreadable> = readAs(PackageJsonSchema);

export const readVersionedPackageJson: (
  directory: string,
) => Effect.Effect<VersionedPackageJson, PackageJsonUnreadable> = readAs(
  VersionedPackageJsonSchema,
);

export const readRawPackageJson: (
  directory: string,
) => Effect.Effect<PackageJsonFields, PackageJsonUnreadable> = (directory) =>
  loaded(directory).pipe(
    Effect.flatMap(({ content }) => decodedAs(RawPackageJson, directory)(content)),
  );

const fieldsOf = Effect.fn(function* fieldsOf(directory: string, change: PackageJsonChange) {
  if (!Predicate.isFunction(change)) {
    return change;
  }
  const current = yield* readPackageJson(directory);
  return change(current);
});

export const updatePackageJson = Effect.fn(function* updatePackageJson(
  directory: string,
  change: PackageJsonChange,
) {
  const fields = yield* fieldsOf(directory, change);
  const manifest = yield* loaded(directory);
  yield* Effect.tryPromise({
    try: () => manifest.update({ ...fields }).save(),
    catch: unreadable(directory),
  });
}, oneChangeAtATime);

export const writePackageJson = Effect.fn(function* writePackageJson(
  directory: string,
  fields: PackageJsonFields,
) {
  const created = yield* Effect.tryPromise({
    try: () => NpmPackageJson.create(directory, { data: { ...fields } }),
    catch: unreadable(directory),
  });
  yield* Effect.tryPromise({ try: () => created.save(), catch: unreadable(directory) });
});

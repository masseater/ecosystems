import { Schema } from "effect";

/** Shape of an object from names to strings. */
const StringMap = Schema.Record(Schema.String, Schema.String);

/** Shape of a list of strings. */
const Strings = Schema.Array(Schema.String);

/** Shape of the settings of one peer dependency. */
const PeerMeta = Schema.Struct({ optional: Schema.optional(Schema.Boolean) });

/** Shape of the commands a package installs, as one path or named paths. */
export const Bin = Schema.Union([Schema.String, StringMap]);

/** Shape of where a package's source lives, as a URL or an object with a directory. */
export const Repository = Schema.Union([
  Schema.String,
  Schema.Struct({ url: Schema.String, directory: Schema.optional(Schema.String) }),
]);

/** Shape of the native addon a package ships, with the targets it is built for. */
export const Native = Schema.Struct({ binary: Schema.String, targets: Strings });

/** Shape of the fields a package replaces when it is published. */
export const PublishConfig = Schema.Struct({
  exports: Schema.optional(Schema.Unknown),
  bin: Schema.optional(Bin),
});

/**
 * Fields of a package manifest that the tools read, all optional.
 * @hime5 node-repo.package-json.fields
 */
const fields = {
  name: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  private: Schema.optional(Schema.Boolean),
  description: Schema.optional(Schema.String),
  keywords: Schema.optional(Strings),
  homepage: Schema.optional(Schema.String),
  repository: Schema.optional(Repository),
  files: Schema.optional(Strings),
  main: Schema.optional(Schema.String),
  types: Schema.optional(Schema.String),
  typings: Schema.optional(Schema.String),
  bin: Schema.optional(Bin),
  exports: Schema.optional(Schema.Unknown),
  imports: Schema.optional(Schema.Unknown),
  sideEffects: Schema.optional(Schema.Unknown),
  publishConfig: Schema.optional(PublishConfig),
  native: Schema.optional(Native),
  scripts: Schema.optional(StringMap),
  engines: Schema.optional(StringMap),
  dependencies: Schema.optional(StringMap),
  devDependencies: Schema.optional(StringMap),
  peerDependencies: Schema.optional(StringMap),
  optionalDependencies: Schema.optional(StringMap),
  peerDependenciesMeta: Schema.optional(Schema.Record(Schema.String, PeerMeta)),
  pnpm: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)),
  overrides: Schema.optional(Schema.Unknown),
  resolutions: Schema.optional(Schema.Unknown),
  "size-limit": Schema.optional(Schema.Unknown),
};

/** Shape of a package manifest, read for the fields the tools use. */
export const PackageJsonSchema = Schema.Struct(fields);

/** A package manifest as the tools read it. */
export type PackageJson = typeof PackageJsonSchema.Type;

/** Shape of a package manifest that has a name and a version, as a published one does. */
export const VersionedPackageJsonSchema = Schema.Struct({
  ...fields,
  name: Schema.String,
  version: Schema.String,
});

/** A package manifest with a name and a version. */
export type VersionedPackageJson = typeof VersionedPackageJsonSchema.Type;

/**
 * File name of a package manifest.
 * @hime5 node-repo.package-json.file
 */
export const PACKAGE_JSON_FILE = "package.json";

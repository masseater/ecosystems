import { Schema } from "effect";

const StringMap = Schema.Record(Schema.String, Schema.String);

const Strings = Schema.Array(Schema.String);

const PeerMeta = Schema.Struct({ optional: Schema.optional(Schema.Boolean) });

export const Bin = Schema.Union([Schema.String, StringMap]);

export const Repository = Schema.Union([
  Schema.String,
  Schema.Struct({ url: Schema.String, directory: Schema.optional(Schema.String) }),
]);

export const Native = Schema.Struct({
  binary: Schema.String,
  targets: Strings,
  executable: Schema.optional(Schema.Boolean),
});

export const PublishConfig = Schema.Struct({
  exports: Schema.optional(Schema.Unknown),
  bin: Schema.optional(Bin),
});

/** @hime5 node-repo.package-json.fields Manifest entries the toolchain reads, all optional, shared by the loose and the versioned manifest shapes. */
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

export const PackageJsonSchema = Schema.Struct(fields);

export type PackageJson = typeof PackageJsonSchema.Type;

export const VersionedPackageJsonSchema = Schema.Struct({
  ...fields,
  name: Schema.String,
  version: Schema.String,
});

export type VersionedPackageJson = typeof VersionedPackageJsonSchema.Type;

/** @hime5 node-repo.package-json.file-name File name npm reads a package manifest from in each package directory. */
export const PACKAGE_JSON_FILE = "package.json";

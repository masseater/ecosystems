import { Schema } from "effect";

/** @hime5 pnpm-files.package-json.string-map */
const StringMap = Schema.Record(Schema.String, Schema.String);

/** @hime5 pnpm-files.package-json.strings */
const Strings = Schema.Array(Schema.String);

/** @hime5 pnpm-files.package-json.unknown-fields */
const UnknownFields = [Schema.Record(Schema.String, Schema.Unknown)] as const;

/** @hime5 pnpm-files.package-json.bugs-fields */
const BugsFields = Schema.Struct({
  url: Schema.optional(Schema.String),
  email: Schema.optional(Schema.String),
});

/** @hime5 pnpm-files.package-json.bugs */
const Bugs = Schema.Union([Schema.String, Schema.StructWithRest(BugsFields, UnknownFields)]);

/** @hime5 pnpm-files.package-json.peer-meta */
const PeerMeta = Schema.StructWithRest(
  Schema.Struct({ optional: Schema.optional(Schema.Boolean) }),
  UnknownFields,
);

/** @hime5 pnpm-files.package-json.bin */
const Bin = Schema.Union([Schema.String, StringMap]);

/** @hime5 pnpm-files.package-json.repository-fields */
const RepositoryFields = Schema.Struct({
  url: Schema.String,
  directory: Schema.optional(Schema.String),
});

/** @hime5 pnpm-files.package-json.repository */
const Repository = Schema.Union([
  Schema.String,
  Schema.StructWithRest(RepositoryFields, UnknownFields),
]);

/** @hime5 pnpm-files.package-json.native */
const Native = Schema.StructWithRest(
  Schema.Struct({
    binary: Schema.String,
    targets: Strings,
    executable: Schema.optional(Schema.Boolean),
  }),
  UnknownFields,
);

/** @hime5 pnpm-files.package-json.publish-config */
const PublishConfig = Schema.StructWithRest(
  Schema.Struct({
    exports: Schema.optional(Schema.Unknown),
    bin: Schema.optional(Bin),
  }),
  UnknownFields,
);

/** @hime5 pnpm-files.package-json.fields */
const fields = {
  name: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  private: Schema.optional(Schema.Boolean),
  description: Schema.optional(Schema.String),
  keywords: Schema.optional(Strings),
  homepage: Schema.optional(Schema.String),
  bugs: Schema.optional(Bugs),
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

/** @hime5 pnpm-files.package-json.package-json-schema */
export const PackageJsonSchema = Schema.Struct(fields);

export type PackageJson = typeof PackageJsonSchema.Type;

/** @hime5 pnpm-files.package-json.versioned-package-json-schema */
export const VersionedPackageJsonSchema = Schema.Struct({
  ...fields,
  name: Schema.String,
  version: Schema.String,
});

export type VersionedPackageJson = typeof VersionedPackageJsonSchema.Type;

import { Schema } from "effect";

/**
 * Object of string values keyed by name, the shape of scripts, engines and dependency lists in a
 * manifest.
 */
const StringMap = Schema.Record(Schema.String, Schema.String);

/** List of text entries, such as keywords or published files. */
const Strings = Schema.Array(Schema.String);

/** Per-peer settings in peerDependenciesMeta, telling npm whether a peer may be missing. */
const PeerMeta = Schema.Struct({ optional: Schema.optional(Schema.Boolean) });

/** Executables a package installs: one path, or command names mapped to paths. */
export const Bin = Schema.Union([Schema.String, StringMap]);

/**
 * Where a package's source lives, as a shorthand or as a URL with an optional subdirectory of a
 * monorepo.
 */
export const Repository = Schema.Union([
  Schema.String,
  Schema.Struct({ url: Schema.String, directory: Schema.optional(Schema.String) }),
]);

/**
 * Prebuilt binary a package ships per platform: its file stem, the targets built, and whether it
 * runs as a program rather than loads as an addon.
 */
export const Native = Schema.Struct({
  binary: Schema.String,
  targets: Strings,
  executable: Schema.optional(Schema.Boolean),
});

/** Entry points and executables that replace the development ones when the package is published. */
export const PublishConfig = Schema.Struct({
  exports: Schema.optional(Schema.Unknown),
  bin: Schema.optional(Bin),
});

/**
 * Manifest entries the toolchain reads, all optional, shared by the loose and the versioned
 * manifest shapes.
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

/**
 * Decodes a manifest whose every known field may be missing, for workspaces that are not published.
 */
export const PackageJsonSchema = Schema.Struct(fields);

/** Decoded manifest of any workspace, published or not. */
export type PackageJson = typeof PackageJsonSchema.Type;

/** Decodes a manifest that must carry a name and a version, as a publishable package does. */
export const VersionedPackageJsonSchema = Schema.Struct({
  ...fields,
  name: Schema.String,
  version: Schema.String,
});

/** Decoded manifest of a package that can be published, with its name and version known. */
export type VersionedPackageJson = typeof VersionedPackageJsonSchema.Type;

/**
 * File name npm reads a package manifest from in each package directory.
 * @hime5 node-repo.package-json.file-name
 */
export const PACKAGE_JSON_FILE = "package.json";

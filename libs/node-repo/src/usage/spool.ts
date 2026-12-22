import { findPackageJSON } from "node:module";
import { pathToFileURL } from "node:url";

import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Random,
  Schema,
  pipe,
} from "effect";
import type { Context, Scope } from "effect";
import { KeyValueStore } from "effect/persistence";
import type { SqlError } from "effect/sql";

import { TallyList } from "./tally.ts";
import type { Tally } from "./tally.ts";

/** @hime5 node-repo.usage.spool.seen */
export interface Seen {
  readonly moduleUrl: string;
  readonly kind: string;
  readonly name: string;
  readonly calls: number;
}

/** @hime5 node-repo.usage.spool.manifest-fields */
const ManifestFields = Schema.Struct({ name: Schema.String, version: Schema.String });

type Manifest = typeof ManifestFields.Type;

/** @hime5 node-repo.usage.spool.services */
type Services = FileSystem.FileSystem | Path.Path;

const decodeManifest = Schema.decodeUnknownOption(Schema.fromJsonString(ManifestFields));

const encodeTallies = Schema.encodeEffect(Schema.fromJsonString(TallyList));

const packageJsonAbove = Option.liftThrowable((directory: string) =>
  findPackageJSON(pathToFileURL(`${directory}/`)),
);

const manifestIn = (file: string): Effect.Effect<Option.Option<Manifest>, never, Services> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) => fs.readFileString(file)),
    Effect.option,
    Effect.map(Option.flatMap(decodeManifest)),
  );

const manifestAbove = (
  directory: string,
): Effect.Effect<Option.Option<Manifest>, never, Services> =>
  Effect.gen(function* manifestAboveDirectory() {
    const path = yield* Path.Path;
    const file = Option.flatMap(packageJsonAbove(directory), Option.fromNullishOr);
    if (Option.isNone(file)) {
      return Option.none<Manifest>();
    }
    const found = yield* manifestIn(file.value);
    const parent = path.dirname(path.dirname(file.value));
    if (Option.isSome(found) || parent === path.dirname(file.value)) {
      return found;
    }
    return yield* manifestAbove(parent);
  });

const tallyOf = ({
  moduleUrl,
  kind,
  name,
  calls,
}: Seen): Effect.Effect<Option.Option<Tally>, never, Services> =>
  Effect.gen(function* tallyOfSeen() {
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(moduleUrl)).pipe(Effect.option);
    if (Option.isNone(file)) {
      return Option.none<Tally>();
    }
    const manifest = yield* manifestAbove(path.dirname(file.value));
    return pipe(
      manifest,
      Option.map(({ name: library, version }): Tally => ({ library, version, kind, name, calls })),
    );
  });

const written = (
  seen: readonly Seen[],
): Effect.Effect<void, never, Services | KeyValueStore.KeyValueStore> =>
  Effect.gen(function* writeSpool() {
    const store = yield* KeyValueStore.KeyValueStore;
    const tallies = yield* Effect.forEach(seen, tallyOf, { concurrency: "unbounded" }).pipe(
      Effect.map(Arr.getSomes),
    );
    const text = yield* encodeTallies(tallies);
    const suffix = yield* Random.nextInt;
    yield* store.set(`${String(process.pid)}-${String(suffix)}`, text);
  }).pipe(Effect.ignore);

const taggedError = Schema.TaggedError;

class NodeServicesMissing extends taggedError<
  NodeServicesMissing,
  { readonly brand: unique symbol }
>()("NodeServicesMissing", { message: Schema.String }) {}

const nodeServices = (
  spool: string,
): Effect.Effect<
  Context.Context<Services | KeyValueStore.KeyValueStore>,
  NodeServicesMissing | SqlError.SqlError,
  Scope.Scope
> =>
  Effect.tryPromise({
    try: () =>
      Promise.all([
        import("@effect/platform-node-shared/NodeFileSystem"),
        import("@effect/platform-node-shared/NodePath"),
        import("#/local-state/index.ts"),
      ]),
    catch: () =>
      NodeServicesMissing.make({
        message: "@effect/platform-node-shared or @effect/sql-sqlite-node could not be loaded",
      }),
  }).pipe(
    Effect.flatMap(([fileSystem, path, { storeAt }]) =>
      Layer.mergeAll(fileSystem.layer, path.layer, storeAt(spool)).pipe(Layer.build),
    ),
  );

export const spoolWritten =
  (spool: string) =>
  (seen: readonly Seen[]): Effect.Effect<void> =>
    nodeServices(spool).pipe(
      Effect.flatMap((services: Context.Context<Services | KeyValueStore.KeyValueStore>) =>
        Effect.provideContext(written(seen), services),
      ),
      Effect.scoped,
      Effect.ignore,
    );

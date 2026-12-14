import { layer as nodeFileSystem } from "@effect/platform-node/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node/NodePath";
import { SqliteClient } from "@effect/sql-sqlite-node";
import { Effect, FileSystem, Layer, Path, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";
import type { SqlClient, SqlError } from "effect/sql";

/** @hime5 node-repo.sqlite-store.options */
export interface SqliteStoreOptions {
  readonly file: string;
  readonly table?: string;
}

/**
 * @hime5 node-repo.sqlite-store.sqlite-store
 * @stability experimental
 */
export type SqliteStore = KeyValueStore.KeyValueStore | SqlClient.SqlClient;

const madeDirectory = Effect.fn("madeDirectory")(function* madeDirectory(file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(Effect.orDie);
});

const directoryMade = (file: string): Layer.Layer<never> =>
  Layer.effectDiscard(madeDirectory(file)).pipe(Layer.provide([nodeFileSystem, nodePath]));

/** @stability experimental */
export const sqliteStore = (
  options: SqliteStoreOptions,
): Layer.Layer<SqliteStore, SqlError.SqlError> =>
  KeyValueStore.layerSql(Struct.omit(options, ["file"])).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: options.file })),
    Layer.provide(directoryMade(options.file)),
  );

/** @stability experimental */
export const withSqliteStore =
  (options: SqliteStoreOptions) =>
  <Value, Failure, Requirements>(
    effect: Effect.Effect<Value, Failure, Requirements>,
  ): Effect.Effect<Value, Failure | SqlError.SqlError, Exclude<Requirements, SqliteStore>> =>
    Layer.build(sqliteStore(options)).pipe(
      Effect.flatMap((context) => Effect.provideContext(effect, context)),
      Effect.scoped,
    );

/**
 * @hime5 node-repo.sqlite-store.store-use
 * @stability experimental
 */
export type StoreUse<Value, Failure, Requirements = never> = (
  store: KeyValueStore.KeyValueStore,
) => Effect.Effect<Value, Failure, Requirements>;

/** @stability experimental */
export const inSqliteStore = <Value, Failure, Requirements>(
  options: SqliteStoreOptions,
  use: StoreUse<Value, Failure, Requirements>,
): Effect.Effect<Value, Failure | SqlError.SqlError, Exclude<Requirements, SqliteStore>> =>
  KeyValueStore.KeyValueStore.pipe(Effect.flatMap(use), withSqliteStore(options));

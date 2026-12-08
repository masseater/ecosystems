import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Effect, FileSystem, Layer, Path } from "effect";
import type { PlatformError } from "effect";
import { Migrator, SqlClient } from "effect/sql";
import type { SqlError } from "effect/sql";

/**
 * Services a migrated SQLite connection provides, usable through either the SQLite-specific or the
 * generic SQL client.
 * @internal
 */
export type Database = SqliteClient.SqliteClient | SqlClient.SqlClient;
/**
 * Ways opening the SQLite database can fail: a migration, a query or the file system.
 * @internal
 */
export type DatabaseFailure =
  | Migrator.MigrationError
  | SqlError.SqlError
  | PlatformError.PlatformError;

/**
 * Loads the SQLite extensions in order and turns on foreign key enforcement before the database is
 * used.
 */
const prepared = (extensions: readonly string[]): Layer.Layer<never, SqlError.SqlError, Database> =>
  Layer.effectDiscard(
    Effect.gen(function* prepare() {
      const client = yield* SqliteClient.SqliteClient;
      yield* Effect.forEach(extensions, (extension) => client.loadExtension(extension), {
        concurrency: 1,
        discard: true,
      });
      const sql = yield* SqlClient.SqlClient;
      yield* sql`pragma foreign_keys = on`;
    }),
  );

/**
 * Opens a SQLite file inside a directory it creates, loads extensions, enforces foreign keys and
 * runs the migrations.
 */
const databaseAt = ({
  directory,
  file,
  migrations,
  extensions,
}: Readonly<{
  directory: string;
  file: string;
  migrations: Readonly<Record<string, Effect.Effect<void, unknown, SqlClient.SqlClient>>>;
  extensions: readonly string[];
}>): Layer.Layer<Database, DatabaseFailure, FileSystem.FileSystem | Path.Path> =>
  Layer.unwrap(
    Effect.gen(function* database() {
      const path = yield* Path.Path;
      const fs = yield* FileSystem.FileSystem;
      yield* fs.makeDirectory(directory, { recursive: true });
      const client = SqliteClient.layer({ filename: path.join(directory, file) });
      return SqliteMigrator.layer({ loader: Migrator.fromRecord({ ...migrations }) }).pipe(
        Layer.provideMerge(prepared(extensions)),
        Layer.provideMerge(client),
      );
    }),
  );

/**
 * Public entry for opening a prepared and migrated SQLite database as a layer.
 * @internal
 */
export const sqliteLayer = databaseAt;

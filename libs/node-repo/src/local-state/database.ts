import { SqliteClient } from "@effect/sql-sqlite-node";
import { Effect, FileSystem, Layer, Path } from "effect";
import type { PlatformError } from "effect";
import { SqlError } from "effect/sql";
import type { SqlClient } from "effect/sql";

type SqliteOptions = Omit<Parameters<typeof SqliteClient.layer>[0], "filename">;

const disconnected = (cause: PlatformError.PlatformError): SqlError.SqlError =>
  SqlError.SqlError.make({
    reason: SqlError.ConnectionError.make({ cause, operation: "connect" }),
  });

/** @internal */
export const databaseAt = (
  file: string,
  options: SqliteOptions = {},
): Layer.Layer<
  SqliteClient.SqliteClient | SqlClient.SqlClient,
  SqlError.SqlError,
  FileSystem.FileSystem | Path.Path
> =>
  Layer.unwrap(
    Effect.gen(function* database() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      yield* fs
        .makeDirectory(path.dirname(file), { recursive: true })
        .pipe(Effect.mapError(disconnected));
      return SqliteClient.layer({ ...options, filename: file });
    }),
  );

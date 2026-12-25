import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { reasonOf } from "@r_masseater/quinvaro";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { SqlError } from "effect/sql";
import type { SqlClient } from "effect/sql";

import { databaseAt } from "./database.ts";
import { placeOf } from "./place.ts";
import type { Place } from "./place.ts";

/** @hime5 node-repo.local-state.store.extension */
const STORE_EXTENSION = ".db";

/**
 * @hime5 node-repo.local-state.store.local-store
 * @internal
 */
export type LocalStore = KeyValueStore.KeyValueStore | SqlClient.SqlClient;

const unusable =
  (file: string) =>
  ({ reason: { cause, operation } }: SqlError.SqlError): SqlError.SqlError =>
    SqlError.SqlError.make({
      reason: SqlError.classifySqliteError(cause, {
        message: `the store ${file} cannot be used: ${reasonOf(cause)}`,
        operation,
      }),
    });

/** @internal */
export const storeAt = (file: string): Layer.Layer<LocalStore, SqlError.SqlError> =>
  KeyValueStore.layerSql().pipe(
    Layer.provideMerge(databaseAt(file)),
    Layer.provide([nodeFileSystem, nodePath]),
    Layer.build,
    Effect.mapError(unusable(file)),
    Layer.effectContext,
  );

/** @stability experimental */
export const localStore = (place: Place): Layer.Layer<LocalStore, SqlError.SqlError> =>
  Layer.unwrap(
    placeOf({ ...place, name: `${place.name}${STORE_EXTENSION}` }).pipe(
      Effect.map(storeAt),
      Effect.provide([nodePath]),
    ),
  );

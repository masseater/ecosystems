import { findPackageJSON } from "node:module";

import { Array as Arr, Effect, FileSystem, Hash, Option, Path, Schema, pipe } from "effect";
import { RpcSchema } from "effect/rpc";
import type { Rpc, RpcGroup } from "effect/rpc";

/** @hime5 local-rpc-server.local-server.no-package */
const NO_PACKAGE = "";

const encodeIdentity = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const isDescribed = (rpc: Rpc.Any): rpc is Rpc.AnyWithProps => "payloadSchema" in rpc;

const shapesOf = (schema: Schema.Constraint): readonly unknown[] => {
  if (RpcSchema.isStreamSchema(schema)) {
    return [...shapesOf(schema.success), ...shapesOf(schema.error)];
  }
  return [Schema.toJsonSchemaDocument(schema)];
};

const contractOf = <Rpcs extends Rpc.Any>(rpcs: RpcGroup.RpcGroup<Rpcs>): unknown => {
  const requests: readonly Rpc.Any[] = [...rpcs.requests.values()];
  return pipe(
    requests,
    Arr.filter((rpc) => isDescribed(rpc)),
    Arr.map(({ _tag, payloadSchema, successSchema, errorSchema }) => [
      _tag,
      pipe(
        [payloadSchema, successSchema, errorSchema],
        Arr.flatMap((schema) => shapesOf(schema)),
      ),
    ]),
  );
};

const manifestOf = (main: URL): Effect.Effect<string, never, FileSystem.FileSystem> =>
  Effect.gen(function* manifest() {
    const fs = yield* FileSystem.FileSystem;
    const file = yield* Effect.fromNullishOr(findPackageJSON(main));
    return yield* fs.readFileString(file);
  }).pipe(Effect.orElseSucceed(() => NO_PACKAGE));

/** @internal */
export const nameOf = <Rpcs extends Rpc.Any>(
  main: URL,
  rpcs: RpcGroup.RpcGroup<Rpcs>,
): Effect.Effect<string, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* name() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(main);
    const { mtime } = yield* fs.stat(file);
    const version = yield* encodeIdentity({
      contract: contractOf(rpcs),
      manifest: yield* manifestOf(main),
      written: pipe(mtime, Option.map(Number), Option.toArray),
    });
    return `${Hash.string(version).toString()} ${file}`;
  }).pipe(Effect.orDie);

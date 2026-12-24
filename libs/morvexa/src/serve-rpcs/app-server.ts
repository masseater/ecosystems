import { Effect } from "effect";
import type { FileSystem, Layer, Option, Path } from "effect";
import type { Rpc, RpcGroup } from "effect/rpc";

import { untilParentExits } from "./parent-process.ts";
import { serveIn } from "./serve-in.ts";

type AppServer<Rpcs extends Rpc.Any> = Readonly<{
  rpcs: RpcGroup.RpcGroup<Rpcs>;
  directory: string;
  parentPid: Option.Option<string>;
}>;

/** @stability experimental */
export const appServer =
  <Rpcs extends Rpc.Any>({ rpcs, directory, parentPid }: AppServer<Rpcs>) =>
  <Failure, Requirements>(
    handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, Failure, Requirements>,
  ): Effect.Effect<
    void,
    Failure,
    | FileSystem.FileSystem
    | Path.Path
    | Requirements
    | Rpc.Middleware<Rpcs>
    | Rpc.ServicesServer<Rpcs>
  > =>
    untilParentExits(parentPid).pipe(
      Effect.raceFirst(
        serveIn({
          directory,
          rpcs,
          handlers,
          until: (protocol) => Effect.succeed([protocol, Effect.never] as const),
        }),
      ),
    );

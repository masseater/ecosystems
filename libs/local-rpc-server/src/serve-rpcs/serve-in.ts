import { Context, Effect, Layer } from "effect";
import type { FileSystem, Path } from "effect";
import { RpcServer } from "effect/rpc";
import type { Rpc, RpcGroup } from "effect/rpc";

import { transportLayer } from "./transport.ts";

type Protocol = (typeof RpcServer.Protocol)["Service"];

type Serving<Rpcs extends Rpc.Any, Failure, Requirements> = Readonly<{
  directory: string;
  rpcs: RpcGroup.RpcGroup<Rpcs>;
  handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, Failure, Requirements>;
  until: (protocol: Protocol) => Effect.Effect<readonly [Protocol, Effect.Effect<void>]>;
}>;

/** @internal */
export const serveIn = <Rpcs extends Rpc.Any, Failure, Requirements>({
  directory,
  rpcs,
  handlers,
  until,
}: Serving<Rpcs, Failure, Requirements>): Effect.Effect<
  void,
  Failure,
  FileSystem.FileSystem | Path.Path | Requirements | Rpc.Middleware<Rpcs> | Rpc.ServicesServer<Rpcs>
> =>
  Effect.gen(function* serving() {
    const transport = yield* Layer.build(transportLayer(directory));
    const [protocol, stopped] = yield* until(Context.get(transport, RpcServer.Protocol));
    const server = RpcServer.layer(rpcs).pipe(
      Layer.provide(handlers),
      Layer.provide(Layer.succeed(RpcServer.Protocol, protocol)),
    );
    yield* Layer.launch(server).pipe(Effect.raceFirst(stopped));
  }).pipe(Effect.scoped);

import { Effect, FileSystem, Layer, Match, Option, Path, Redacted, Schema } from "effect";
import type { NetAddress } from "effect/net";
import { SocketServer } from "effect/socket";

import { ENDPOINT_FILE, ServerEndpoint } from "#/contract/index.ts";

import { ServerToken } from "./token.ts";

/** @hime5 local-rpc-server.endpoint-file.owner-only-mode */
const OWNER_ONLY = 0o600;

const portOf = Match.type<NetAddress.SocketAddress>().pipe(
  Match.tag("UnixPathAddress", () => Option.none<number>()),
  Match.orElse(({ port }) => Option.some(port)),
);

const encodeEndpoint = Schema.encodeEffect(Schema.fromJsonString(ServerEndpoint));

/** @hime5 local-rpc-server.endpoint-file.endpoint-text */
const endpointText = Effect.gen(function* endpointText() {
  const { address } = yield* SocketServer.SocketServer;
  const { token } = yield* ServerToken;
  const port = yield* Effect.fromOption(portOf(address));
  return yield* encodeEndpoint({ port, token: Redacted.value(token) });
}).pipe(Effect.orDie);

/** @internal */
export const endpointFileLayer = (
  directory: string,
): Layer.Layer<
  never,
  never,
  FileSystem.FileSystem | Path.Path | ServerToken | SocketServer.SocketServer
> =>
  Layer.effectDiscard(
    Effect.gen(function* endpointFile() {
      const path = yield* Path.Path;
      const fs = yield* FileSystem.FileSystem;
      const text = yield* endpointText;
      const file = path.join(directory, ENDPOINT_FILE);
      const remove = fs.remove(file).pipe(Effect.ignore);
      yield* fs.makeDirectory(directory, { recursive: true });
      yield* remove;
      const removeOwn = fs.readFileString(file).pipe(
        Effect.flatMap((found) => Effect.when(remove, Effect.succeed(found === text))),
        Effect.ignore,
      );
      yield* Effect.acquireRelease(
        fs.writeFileString(file, text, { mode: OWNER_ONLY }),
        () => removeOwn,
      );
    }).pipe(Effect.orDie),
  );

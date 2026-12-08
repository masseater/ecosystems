import { Effect, FileSystem, Layer, Path, Redacted, Schema } from "effect";
import { SocketServer } from "effect/socket";

import { EndpointDirectory, ENDPOINT_FILE, ServerEndpoint, ServerToken } from "#/endpoint/index.ts";
import { portOf } from "#/socket-port.ts";

/** @hime5 node-repo.endpoint-file-layer.owner-only-mode File mode that lets only the owner read the endpoint file, since it holds the access token. */
const OWNER_ONLY = 0o600;

const encodeEndpoint = Schema.encodeEffect(Schema.fromJsonString(ServerEndpoint));

/** @hime5 node-repo.endpoint-file-layer.endpoint-text JSON text with the server's port and token that clients read to connect. */
const endpointText = Effect.gen(function* endpointText() {
  const { address } = yield* SocketServer.SocketServer;
  const { token } = yield* ServerToken;
  const port = yield* Effect.fromOption(portOf(address));
  return yield* encodeEndpoint({ port, token: Redacted.value(token) });
});

/** @hime5 node-repo.endpoint-file-layer.layer Writes the endpoint file while the server runs and removes it on shutdown, so clients can find the server. @internal */
export const endpointFileLayer = Layer.effectDiscard(
  Effect.gen(function* endpointFile() {
    const dataDirectory = yield* EndpointDirectory;
    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const text = yield* endpointText;
    const file = path.join(dataDirectory, ENDPOINT_FILE);
    const remove = fs.remove(file).pipe(Effect.ignore);
    yield* fs.makeDirectory(dataDirectory, { recursive: true });
    yield* remove;
    yield* Effect.acquireRelease(
      fs.writeFileString(file, text, { mode: OWNER_ONLY }),
      () => remove,
    );
  }),
);

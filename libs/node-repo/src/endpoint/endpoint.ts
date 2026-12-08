import { Duration, Effect, Schedule, Schema } from "effect";

/** @hime5 node-repo.endpoint.endpoint-file File where a running local server records its port and token for clients to find it. */
export const ENDPOINT_FILE = "endpoint.json";

/** @hime5 node-repo.endpoint.host Loopback address the local server binds to, keeping it off the network. */
export const HOST = "127.0.0.1";

/** @hime5 node-repo.endpoint.token-parameter Query parameter carrying the access token on the connection URL. */
export const TOKEN_PARAMETER = "token";

/** @hime5 node-repo.endpoint.read-interval Wait between attempts to read the endpoint file while the server is starting. */
const READ_INTERVAL = Duration.fromInputUnsafe("1 second");

export const ServerEndpoint = Schema.Struct({ port: Schema.Int, token: Schema.String }).annotate({
  identifier: "ServerEndpoint",
});

const ServerEndpointJson = Schema.fromJsonString(ServerEndpoint);

const decodeEndpoint = Schema.decodeUnknownEffect(ServerEndpointJson);

const urlOf = ({ port, token }: typeof ServerEndpoint.Type): string =>
  `ws://${HOST}:${port.toString()}/?${TOKEN_PARAMETER}=${encodeURIComponent(token)}`;

export const awaitEndpoint = <Failure>(
  read: Effect.Effect<string, Failure>,
): Effect.Effect<string> =>
  read.pipe(
    Effect.flatMap(decodeEndpoint),
    Effect.map(urlOf),
    Effect.retry({ schedule: Schedule.spaced(READ_INTERVAL) }),
    Effect.orDie,
  );

import { Duration, Effect, Schedule, Schema } from "effect";

/**
 * File where a running local server records its port and token for clients to find it.
 * @hime5 node-repo.endpoint.endpoint-file
 */
export const ENDPOINT_FILE = "endpoint.json";

/**
 * Loopback address the local server binds to, keeping it off the network.
 * @hime5 node-repo.endpoint.host
 */
export const HOST = "127.0.0.1";

/**
 * Query parameter carrying the access token on the connection URL.
 * @hime5 node-repo.endpoint.token-parameter
 */
export const TOKEN_PARAMETER = "token";

/**
 * Wait between attempts to read the endpoint file while the server is starting.
 * @hime5 node-repo.endpoint.read-interval
 */
const READ_INTERVAL = Duration.fromInputUnsafe("1 second");

/** Port and access token a local server publishes so clients can reach it. */
export const ServerEndpoint = Schema.Struct({ port: Schema.Int, token: Schema.String }).annotate({
  identifier: "ServerEndpoint",
});

/** Endpoint record as stored in the endpoint file's JSON text. */
const ServerEndpointJson = Schema.fromJsonString(ServerEndpoint);

/** Parses endpoint file text, failing while the file is absent or half written. */
const decodeEndpoint = Schema.decodeUnknownEffect(ServerEndpointJson);

/** Builds the WebSocket address with the token that a client connects to. */
const urlOf = ({ port, token }: typeof ServerEndpoint.Type): string =>
  `ws://${HOST}:${port.toString()}/?${TOKEN_PARAMETER}=${encodeURIComponent(token)}`;

/**
 * Keeps reading the endpoint file until it holds a valid record, then gives the server's connection
 * URL.
 */
export const awaitEndpoint = <Failure>(
  read: Effect.Effect<string, Failure>,
): Effect.Effect<string> =>
  read.pipe(
    Effect.flatMap(decodeEndpoint),
    Effect.map(urlOf),
    Effect.retry({ schedule: Schedule.spaced(READ_INTERVAL) }),
    Effect.orDie,
  );

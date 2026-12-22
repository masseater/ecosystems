import { Duration, Effect, Schedule, Schema } from "effect";

/** @hime5 node-repo.endpoint.endpoint-file */
export const ENDPOINT_FILE = "endpoint.json";

/** @hime5 node-repo.endpoint.host */
export const HOST = "127.0.0.1";

/** @hime5 node-repo.endpoint.token-parameter */
export const TOKEN_PARAMETER = "token";

/** @hime5 node-repo.endpoint.read-interval */
const READ_INTERVAL = Duration.fromInputUnsafe("1 second");

/** @hime5 node-repo.endpoint.server-endpoint */
export const ServerEndpoint = Schema.Struct({ port: Schema.Int, token: Schema.String }).annotate({
  identifier: "ServerEndpoint",
});

export const endpointFileIn = (directory: string): string => `${directory}/${ENDPOINT_FILE}`;

/** @hime5 node-repo.endpoint.contract */
const CONTRACT = {
  file: ENDPOINT_FILE,
  host: HOST,
  tokenParameter: TOKEN_PARAMETER,
  schema: ServerEndpoint,
} as const;

export const endpointContract = (): typeof CONTRACT => CONTRACT;

/** @hime5 node-repo.endpoint.server-endpoint-json */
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

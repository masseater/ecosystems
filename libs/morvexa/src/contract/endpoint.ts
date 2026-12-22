import { Effect, Schema } from "effect";

/** @hime5 morvexa.endpoint.file */
export const ENDPOINT_FILE = "endpoint.json";

/** @hime5 morvexa.endpoint.host */
export const HOST = "127.0.0.1";

/** @hime5 morvexa.endpoint.token-parameter */
const TOKEN_PARAMETER = "token";

/** @hime5 morvexa.endpoint.server-endpoint */
export const ServerEndpoint = Schema.Struct({ port: Schema.Int, token: Schema.String }).annotate({
  identifier: "ServerEndpoint",
});

/** @hime5 morvexa.endpoint.contract */
const CONTRACT = {
  file: ENDPOINT_FILE,
  host: HOST,
  tokenParameter: TOKEN_PARAMETER,
  schema: ServerEndpoint,
} as const;

/** @stability experimental */
export const endpointContract = (): typeof CONTRACT => CONTRACT;

const decodeEndpoint = Schema.decodeUnknownEffect(Schema.fromJsonString(ServerEndpoint));

const urlOf = ({ port, token }: typeof ServerEndpoint.Type): string =>
  `ws://${HOST}:${port.toString()}/?${TOKEN_PARAMETER}=${encodeURIComponent(token)}`;

/** @internal */
export const urlIn = (text: string): Effect.Effect<string, Schema.SchemaError> =>
  decodeEndpoint(text).pipe(Effect.map(urlOf));

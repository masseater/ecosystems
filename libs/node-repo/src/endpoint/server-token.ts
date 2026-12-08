import { Context, Layer, Option, Redacted, String, pipe } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";

import { TOKEN_PARAMETER } from "#/endpoint/endpoint.ts";

/**
 * Random bytes in a server's access token, enough that it cannot be guessed.
 * @hime5 node-repo.server-token.token-bytes
 */
const TOKEN_BYTES = 32;

/**
 * Character that starts the query of a handshake URL carrying the token.
 * @hime5 node-repo.server-token.query-mark
 */
const QUERY_MARK = "?";

/** Part of a WebSocket upgrade request whose URL may carry the access token. */
interface Handshake {
  readonly req: { readonly url?: string | undefined };
}

export class ServerToken extends Context.Service<
  ServerToken,
  {
    readonly token: Redacted.Redacted;
    readonly presentedBy: (handshake: Handshake) => boolean;
  }
>()("@r_masseater/node-repo/endpoint/server-token/ServerToken") {}

/**
 * UTF-8 encoder turning tokens into bytes for a constant-time comparison.
 * @hime5 node-repo.server-token.encoder
 */
const encoder = new TextEncoder();

/** Reads the access token from the query of a request URL, if present. */
const tokenIn = (target: string): Option.Option<string> =>
  pipe(
    target,
    String.indexOf(QUERY_MARK),
    Option.map((start) => new URLSearchParams(pipe(target, String.slice(start)))),
    Option.flatMapNullishOr((query) => query.get(TOKEN_PARAMETER)),
  );

/**
 * Provides a fresh random access token per server and checks clients present it, so only local
 * tools that read the endpoint file can connect.
 * @hime5 node-repo.server-token.server-token-layer
 */
export const serverTokenLayer = Layer.sync(ServerToken, () => {
  const token = Hex.encode(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)));
  const expected = encoder.encode(token);
  return ServerToken.of({
    token: Redacted.make(token),
    presentedBy: ({ req: { url } }) =>
      pipe(
        Option.fromUndefinedOr(url),
        Option.flatMap(tokenIn),
        Option.exists((given) => Mac.timingSafeEqual(encoder.encode(given), expected)),
      ),
  });
});

import { Context, Layer, Option, Redacted, String, pipe } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";

import { TOKEN_PARAMETER } from "#/endpoint/endpoint.ts";

/** @hime5 node-repo.server-token.token-bytes Random bytes in a server's access token, enough that it cannot be guessed. */
const TOKEN_BYTES = 32;

/** @hime5 node-repo.server-token.query-mark Character that starts the query of a handshake URL carrying the token. */
const QUERY_MARK = "?";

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

/** @hime5 node-repo.server-token.encoder UTF-8 encoder turning tokens into bytes for a constant-time comparison. */
const encoder = new TextEncoder();

const tokenIn = (target: string): Option.Option<string> =>
  pipe(
    target,
    String.indexOf(QUERY_MARK),
    Option.map((start) => new URLSearchParams(pipe(target, String.slice(start)))),
    Option.flatMapNullishOr((query) => query.get(TOKEN_PARAMETER)),
  );

/** @hime5 node-repo.server-token.server-token-layer Provides a fresh random access token per server and checks clients present it, so only local tools that read the endpoint file can connect. */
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

import { Context, Layer, Option, Redacted, String, pipe } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";

import { endpointContract } from "#/contract/index.ts";

/** @hime5 local-rpc-server.token.bytes */
const TOKEN_BYTES = 32;

/** @hime5 local-rpc-server.token.query-mark */
const QUERY_MARK = "?";

/** @hime5 local-rpc-server.token.handshake */
interface Handshake {
  readonly req: { readonly url?: string | undefined };
}

/** @internal */
export class ServerToken extends Context.Service<
  ServerToken,
  {
    readonly token: Redacted.Redacted;
    readonly presentedBy: (handshake: Handshake) => boolean;
  }
>()("@r_masseater/local-rpc-server/serve-rpcs/token/ServerToken") {}

/** @hime5 local-rpc-server.token.encoder */
const encoder = new TextEncoder();

const tokenIn = (target: string): Option.Option<string> =>
  pipe(
    target,
    String.indexOf(QUERY_MARK),
    Option.map((start) => new URLSearchParams(pipe(target, String.slice(start)))),
    Option.flatMapNullishOr((query) => query.get(endpointContract().tokenParameter)),
  );

/**
 * @hime5 local-rpc-server.token.layer
 * @internal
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

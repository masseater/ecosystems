import { Match, Option } from "effect";
import type { NetAddress } from "effect/net";

/**
 * Extracts the TCP port a server listens on, or nothing when it listens on a Unix socket path.
 * @internal
 */
export const portOf = Match.type<NetAddress.SocketAddress>().pipe(
  Match.tag("UnixPathAddress", () => Option.none<number>()),
  Match.orElse(({ port }) => Option.some(port)),
);

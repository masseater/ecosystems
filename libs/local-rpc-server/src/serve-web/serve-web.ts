import { Effect } from "effect";
import type { Scope } from "effect";
import { serve } from "srvx";

import { HOST } from "#/contract/index.ts";

/** @hime5 local-rpc-server.serve-web.any-free-port */
const ANY_FREE_PORT = 0;

/** @stability experimental */
export const serveWeb = (
  handler: (request: Request) => Promise<Response>,
): Effect.Effect<URL, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.promise(() =>
      serve({
        fetch: handler,
        port: ANY_FREE_PORT,
        hostname: HOST,
        silent: true,
        gracefulShutdown: false,
      }).ready(),
    ),
    (server) => Effect.promise(() => server.close(true)),
  ).pipe(Effect.map(({ url }) => new URL(url ?? `http://${HOST}`)));

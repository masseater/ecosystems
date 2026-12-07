import { Context } from "effect";
import type { Effect } from "effect";

/** @internal */
export class ServerUrl extends Context.Service<
  ServerUrl,
  { readonly url: Effect.Effect<string> }
>()("@r_masseater/node-repo/endpoint/server-url/ServerUrl") {}

import { Context } from "effect";
import type { Effect } from "effect";

/** @internal */
export class ServerUrl extends Context.Service<
  ServerUrl,
  { readonly url: Effect.Effect<string> }
>()("@r_masseater/masseater-utils/entities/endpoint/model/server-url/ServerUrl") {}

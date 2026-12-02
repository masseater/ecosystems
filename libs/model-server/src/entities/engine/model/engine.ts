import { Context } from "effect";
import type { Effect } from "effect";

import type { EmbedPayload, ModelKey, ModelServerError, Vectors } from "#/shared/api/index.ts";

export class Engine extends Context.Service<
  Engine,
  {
    readonly load: (key: ModelKey) => Effect.Effect<void, ModelServerError>;
    readonly embed: (payload: EmbedPayload) => Effect.Effect<Vectors, ModelServerError>;
  }
>()("@r_masseater/model-server/entities/engine/model/engine") {}

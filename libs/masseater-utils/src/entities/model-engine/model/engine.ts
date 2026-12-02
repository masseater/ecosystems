import { Context } from "effect";
import type { Effect } from "effect";

import type {
  EmbedPayload,
  ModelKey,
  ModelServerError,
  Vectors,
} from "#/shared/api/model-server/index.ts";

export class Engine extends Context.Service<
  Engine,
  {
    readonly load: (key: ModelKey) => Effect.Effect<void, ModelServerError>;
    readonly embed: (payload: EmbedPayload) => Effect.Effect<Vectors, ModelServerError>;
  }
>()("@r_masseater/masseater-utils/entities/model-engine/model/engine") {}

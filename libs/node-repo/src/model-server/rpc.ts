import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { ModelServerError } from "./error.ts";

/** @hime5 node-repo.model-server-rpc.max-texts */
const MAX_TEXTS = 32;

/** @hime5 node-repo.model-server-rpc.max-tokens */
const MAX_TOKENS = 2048;

/** @hime5 node-repo.model-server-rpc.min-tokens */
const MIN_TOKENS = 1;

/** @hime5 node-repo.model-server-rpc.model-key-schema */
export const ModelKeySchema = Schema.Struct({ model: Schema.String, dtype: Schema.String });

export type ModelKey = typeof ModelKeySchema.Type;

/** @hime5 node-repo.model-server-rpc.embed-payload-schema */
const EmbedPayloadSchema = Schema.Struct({
  model: Schema.String,
  dtype: Schema.String,
  texts: Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_TEXTS)),
  maxTokens: Schema.Int.check(Schema.isBetween({ minimum: MIN_TOKENS, maximum: MAX_TOKENS })),
});

export type EmbedPayload = typeof EmbedPayloadSchema.Type;

/** @hime5 node-repo.model-server-rpc.vectors-schema */
export const VectorsSchema = Schema.Finite.pipe(Schema.Array, Schema.Array);

export type Vectors = typeof VectorsSchema.Type;

/** @hime5 node-repo.model-server-rpc.status-schema */
const StatusSchema = Schema.Struct({ pid: Schema.Int, models: Schema.Array(Schema.String) });

export type Status = typeof StatusSchema.Type;

/** @internal */
export class ModelRpcs extends RpcGroup.make(
  Rpc.make("Embed", {
    payload: EmbedPayloadSchema,
    success: VectorsSchema,
    error: ModelServerError,
  }),
  Rpc.make("Load", { payload: ModelKeySchema, error: ModelServerError }),
  Rpc.make("Warm", { payload: ModelKeySchema }),
  Rpc.make("Status", { success: StatusSchema }),
) {}

export const modelName = ({ model, dtype }: ModelKey): string => `${model}@${dtype}`;

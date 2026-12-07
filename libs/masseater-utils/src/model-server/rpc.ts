import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { ModelServerError } from "./error.ts";

const MAX_TEXTS = 32;
const MAX_TOKENS = 2048;
const MIN_TOKENS = 1;

export const ModelKeySchema = Schema.Struct({ model: Schema.String, dtype: Schema.String });
export type ModelKey = typeof ModelKeySchema.Type;

const EmbedPayloadSchema = Schema.Struct({
  model: Schema.String,
  dtype: Schema.String,
  texts: Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_TEXTS)),
  maxTokens: Schema.Int.check(Schema.isBetween({ minimum: MIN_TOKENS, maximum: MAX_TOKENS })),
});
export type EmbedPayload = typeof EmbedPayloadSchema.Type;

export const VectorsSchema = Schema.Finite.pipe(Schema.Array, Schema.Array);
export type Vectors = typeof VectorsSchema.Type;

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

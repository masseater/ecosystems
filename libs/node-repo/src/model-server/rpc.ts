import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { ModelServerError } from "./error.ts";

/**
 * Most texts one embed request may carry, bounding the work of a single call.
 * @hime5 node-repo.model-server-rpc.max-texts
 */
const MAX_TEXTS = 32;

/**
 * Largest token budget a text may be truncated to when embedded.
 * @hime5 node-repo.model-server-rpc.max-tokens
 */
const MAX_TOKENS = 2048;

/**
 * Smallest token budget an embed request may ask for.
 * @hime5 node-repo.model-server-rpc.min-tokens
 */
const MIN_TOKENS = 1;

/** Schema of the model and dtype pair that names one loaded model on the server. */
export const ModelKeySchema = Schema.Struct({ model: Schema.String, dtype: Schema.String });

/** Model and dtype pair that names one loaded model on the server. */
export type ModelKey = typeof ModelKeySchema.Type;

/** Schema of an embed request: the model, its dtype, the texts and the token budget per text. */
const EmbedPayloadSchema = Schema.Struct({
  model: Schema.String,
  dtype: Schema.String,
  texts: Schema.Array(Schema.String).check(Schema.isMaxLength(MAX_TEXTS)),
  maxTokens: Schema.Int.check(Schema.isBetween({ minimum: MIN_TOKENS, maximum: MAX_TOKENS })),
});

/** Embed request sent to the model server. */
export type EmbedPayload = typeof EmbedPayloadSchema.Type;

/** Schema of the embedding vectors returned for the texts, one per text. */
export const VectorsSchema = Schema.Finite.pipe(Schema.Array, Schema.Array);

/** Embedding vectors returned for the texts, one per text. */
export type Vectors = typeof VectorsSchema.Type;

/** Schema of the server status: its process id and the models it has loaded. */
const StatusSchema = Schema.Struct({ pid: Schema.Int, models: Schema.Array(Schema.String) });

/** Model server status: its process id and the models it has loaded. */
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

/** Writes a model key as model@dtype for messages and status listings. */
export const modelName = ({ model, dtype }: ModelKey): string => `${model}@${dtype}`;

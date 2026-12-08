import { Schema } from "effect";

/** @hime5 doc-migrate.batch-item */
export const BatchItemSchema = Schema.Struct({
  key: Schema.String,
  file: Schema.String,
  package: Schema.String,
  line: Schema.Int,
  kind: Schema.String,
  name: Schema.String,
  needs: Schema.Array(Schema.Literals(["doc", "tag"])),
  existingDoc: Schema.optional(Schema.String),
  code: Schema.String,
});

export type BatchItem = typeof BatchItemSchema.Type;

/** @hime5 doc-migrate.batch */
export const BatchSchema = Schema.Struct({
  tag: Schema.String,
  items: Schema.Array(BatchItemSchema),
});

/** @hime5 doc-migrate.answer */
export const AnswerSchema = Schema.Struct({
  key: Schema.String,
  description: Schema.optional(Schema.String),
  concept: Schema.optional(Schema.String),
});

export type Answer = typeof AnswerSchema.Type;

/** @hime5 doc-migrate.answers */
export const AnswersSchema = Schema.Struct({ items: Schema.Array(AnswerSchema) });

/** @hime5 doc-migrate.answers-suffix */
export const ANSWERS_SUFFIX = ".answers.json";

/** @hime5 doc-migrate.batch-suffix */
export const BATCH_SUFFIX = ".json";

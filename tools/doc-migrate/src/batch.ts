import { Schema } from "effect";

/** @hime5 doc-migrate.batch-item A definition that still lacks a description or a concept tag, with the materials a model reads to write them. */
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

/** @hime5 doc-migrate.batch A file of definitions that one model run describes, with the JSDoc tag that names a concept. */
export const BatchSchema = Schema.Struct({
  tag: Schema.String,
  items: Schema.Array(BatchItemSchema),
});

/** @hime5 doc-migrate.answer What a model wrote for one definition: the description, the concept id, or both. */
export const AnswerSchema = Schema.Struct({
  key: Schema.String,
  description: Schema.optional(Schema.String),
  concept: Schema.optional(Schema.String),
});

export type Answer = typeof AnswerSchema.Type;

/** @hime5 doc-migrate.answers The answers of one batch, in the file next to it. */
export const AnswersSchema = Schema.Struct({ items: Schema.Array(AnswerSchema) });

/** @hime5 doc-migrate.answers-suffix The end of the name of the file that holds the answers to a batch. */
export const ANSWERS_SUFFIX = ".answers.json";

/** @hime5 doc-migrate.batch-suffix The end of the name of a batch file. */
export const BATCH_SUFFIX = ".json";

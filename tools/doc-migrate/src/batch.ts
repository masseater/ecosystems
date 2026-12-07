import { Schema } from "effect";

/**
 * A definition that still lacks a description or a concept tag, with the materials a model reads to write them.
 * @ya145 doc-migrate.batch-item
 */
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

/** One definition of a batch, as the batch file holds it. */
export type BatchItem = typeof BatchItemSchema.Type;

/**
 * A file of definitions that one model run describes, with the JSDoc tag that names a concept.
 * @ya145 doc-migrate.batch
 */
export const BatchSchema = Schema.Struct({
  tag: Schema.String,
  items: Schema.Array(BatchItemSchema),
});

/**
 * What a model wrote for one definition: the description, the concept id, or both.
 * @ya145 doc-migrate.answer
 */
export const AnswerSchema = Schema.Struct({
  key: Schema.String,
  description: Schema.optional(Schema.String),
  concept: Schema.optional(Schema.String),
});

/** What a model wrote for one definition. */
export type Answer = typeof AnswerSchema.Type;

/**
 * The answers of one batch, in the file next to it.
 * @ya145 doc-migrate.answers
 */
export const AnswersSchema = Schema.Struct({ items: Schema.Array(AnswerSchema) });

/**
 * The end of the name of the file that holds the answers to a batch.
 * @ya145 doc-migrate.answers-suffix
 */
export const ANSWERS_SUFFIX = ".answers.json";

/**
 * The end of the name of a batch file.
 * @ya145 doc-migrate.batch-suffix
 */
export const BATCH_SUFFIX = ".json";

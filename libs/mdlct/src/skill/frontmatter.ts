import { Schema } from "effect";

/** @hime5 mdlct.frontmatter.name-pattern */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** @hime5 mdlct.frontmatter.name-max-length */
const NAME_MAX_LENGTH = 64;

/** @hime5 mdlct.frontmatter.description-max-length */
const DESCRIPTION_MAX_LENGTH = 1024;

/**
 * @hime5 mdlct.frontmatter.skill-name-schema
 * @internal
 */
export const SkillName = Schema.String.check(
  Schema.isPattern(NAME_PATTERN),
  Schema.isMaxLength(NAME_MAX_LENGTH),
);

/** @hime5 mdlct.frontmatter.description-schema */
const Description = Schema.String.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(DESCRIPTION_MAX_LENGTH),
);

/** @hime5 mdlct.frontmatter.allowed-tools-schema */
const AllowedTools = Schema.Union([Schema.String, Schema.Array(Schema.String)]);

/** @hime5 mdlct.frontmatter.metadata-schema */
const Metadata = Schema.Struct({ keywords: Schema.String.check(Schema.isNonEmpty()) });

/**
 * @hime5 mdlct.frontmatter.document-frontmatter-schema
 * @internal
 */
export const DocumentFrontmatterSchema = Schema.Struct({
  description: Description,
  metadata: Schema.optionalKey(Metadata),
});

/**
 * @hime5 mdlct.frontmatter.frontmatter-schema
 * @internal
 */
export const FrontmatterSchema = Schema.Struct({
  name: SkillName,
  description: Description,
  "disable-model-invocation": Schema.optionalKey(Schema.Boolean),
  "argument-hint": Schema.optionalKey(Schema.String),
  "allowed-tools": Schema.optionalKey(AllowedTools),
});

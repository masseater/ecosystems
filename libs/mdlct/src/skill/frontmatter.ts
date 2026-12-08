import { Schema } from "effect";

/**
 * Kebab-case form a skill's identifier must take.
 * @hime5 mdlct.frontmatter.name-pattern
 */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/**
 * Longest identifier Claude Code accepts for a skill.
 * @hime5 mdlct.frontmatter.name-max-length
 */
const NAME_MAX_LENGTH = 64;

/**
 * Longest summary Claude Code accepts in a skill's frontmatter.
 * @hime5 mdlct.frontmatter.description-max-length
 */
const DESCRIPTION_MAX_LENGTH = 1024;

/** Identifier of a skill, kebab-case and within the length Claude Code accepts. */
const SkillName = Schema.String.check(
  Schema.isPattern(NAME_PATTERN),
  Schema.isMaxLength(NAME_MAX_LENGTH),
);

/** Summary that tells an agent when to load a skill or document, required and bounded in length. */
const Description = Schema.String.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(DESCRIPTION_MAX_LENGTH),
);

/** Tools a skill may use without asking, written as one string or a list. */
const AllowedTools = Schema.Union([Schema.String, Schema.Array(Schema.String)]);

/** Extra frontmatter of a skill document, holding the keywords that help agents find it. */
const Metadata = Schema.Struct({ keywords: Schema.String.check(Schema.isNonEmpty()) });

/**
 * Frontmatter required of a reference document that sits beside a skill.
 * @internal
 */
export const DocumentFrontmatterSchema = Schema.Struct({
  description: Description,
  metadata: Schema.optionalKey(Metadata),
});

/**
 * Frontmatter required of a SKILL.md: its identifier, summary and the invocation settings Claude
 * Code reads.
 * @internal
 */
export const FrontmatterSchema = Schema.Struct({
  name: SkillName,
  description: Description,
  "disable-model-invocation": Schema.optionalKey(Schema.Boolean),
  "argument-hint": Schema.optionalKey(Schema.String),
  "allowed-tools": Schema.optionalKey(AllowedTools),
});

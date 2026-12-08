import { Schema } from "effect";

/** @hime5 mdlct.frontmatter.name-pattern Kebab-case form a skill's identifier must take. */
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** @hime5 mdlct.frontmatter.name-max-length Longest identifier Claude Code accepts for a skill. */
const NAME_MAX_LENGTH = 64;

/** @hime5 mdlct.frontmatter.description-max-length Longest summary Claude Code accepts in a skill's frontmatter. */
const DESCRIPTION_MAX_LENGTH = 1024;

const SkillName = Schema.String.check(
  Schema.isPattern(NAME_PATTERN),
  Schema.isMaxLength(NAME_MAX_LENGTH),
);

const Description = Schema.String.check(
  Schema.isNonEmpty(),
  Schema.isMaxLength(DESCRIPTION_MAX_LENGTH),
);

const AllowedTools = Schema.Union([Schema.String, Schema.Array(Schema.String)]);

const Metadata = Schema.Struct({ keywords: Schema.String.check(Schema.isNonEmpty()) });

/** @internal */
export const DocumentFrontmatterSchema = Schema.Struct({
  description: Description,
  metadata: Schema.optionalKey(Metadata),
});

/** @internal */
export const FrontmatterSchema = Schema.Struct({
  name: SkillName,
  description: Description,
  "disable-model-invocation": Schema.optionalKey(Schema.Boolean),
  "argument-hint": Schema.optionalKey(Schema.String),
  "allowed-tools": Schema.optionalKey(AllowedTools),
});

import { Schema } from "effect";

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const NAME_MAX_LENGTH = 64;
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

/** @internal */
export const FrontmatterSchema = Schema.Struct({
  name: SkillName,
  description: Description,
  "disable-model-invocation": Schema.optionalKey(Schema.Boolean),
  "argument-hint": Schema.optionalKey(Schema.String),
  "allowed-tools": Schema.optionalKey(AllowedTools),
});

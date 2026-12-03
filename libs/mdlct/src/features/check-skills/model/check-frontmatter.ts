import { Option, Result, Schema, SchemaIssue, String as Str, pipe } from "effect";

import { FRONTMATTER_LINE, FrontmatterSchema } from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

import type { Finding, SkillFile } from "./finding.ts";

const decode = Schema.decodeUnknownResult(FrontmatterSchema, {
  onExcessProperty: "error",
  errors: "all",
});

const formatIssue = SchemaIssue.makeFormatterDefault();

const NO_FRONTMATTER = "SKILL.md must start with frontmatter that holds name and description.";
const ALLOWED =
  "Only name, description and the Claude Code fields disable-model-invocation, argument-hint and allowed-tools are allowed.";

const findingOf = (skill: SkillFile, message: string): Finding => ({
  rule: "frontmatter",
  file: skill.file,
  line: FRONTMATTER_LINE,
  message,
});

const nameFindings = (skill: SkillFile, name: string): readonly Finding[] =>
  pipe(
    Option.liftPredicate(name, (given) => given !== skill.directory),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (given): readonly Finding[] => [
        {
          rule: "name-matches-directory",
          file: skill.file,
          line: FRONTMATTER_LINE,
          message: `name "${given}" must equal the directory name "${skill.directory}".`,
        },
      ],
    }),
  );

const decodedFindings = (skill: SkillFile, value: unknown): readonly Finding[] =>
  Result.match(decode(value), {
    onSuccess: (frontmatter) => nameFindings(skill, frontmatter.name),
    onFailure: (error) => [
      findingOf(skill, `${ALLOWED} ${Str.replaceAll("\n", " ")(formatIssue(error.issue))}`),
    ],
  });

/** @internal */
export const checkFrontmatter = (skill: SkillFile, document: SkillDocument): readonly Finding[] =>
  Option.match(document.frontmatter, {
    onNone: () => [findingOf(skill, NO_FRONTMATTER)],
    onSome: Result.match({
      onSuccess: (value) => decodedFindings(skill, value),
      onFailure: (reason) => [findingOf(skill, `The frontmatter is not valid YAML: ${reason}`)],
    }),
  });

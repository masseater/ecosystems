import { Option, Result, Schema, SchemaIssue, String as Str } from "effect";

import { FRONTMATTER_LINE, Frontmatter } from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

import type { Finding, SkillFile } from "./finding.ts";

const decode = Schema.decodeUnknownResult(Frontmatter, {
  onExcessProperty: "error",
  errors: "all",
});

const NO_FRONTMATTER = "SKILL.md must start with frontmatter that holds name and description.";

const findingOf = (skill: SkillFile, message: string): Finding => ({
  rule: "frontmatter",
  file: skill.file,
  line: FRONTMATTER_LINE,
  message,
});

const nameFinding = (skill: SkillFile, name: string): readonly Finding[] =>
  name === skill.directory
    ? []
    : [
        {
          rule: "name-matches-directory",
          file: skill.file,
          line: FRONTMATTER_LINE,
          message: `name "${name}" must equal the directory name "${skill.directory}".`,
        },
      ];

const decodedFindings = (skill: SkillFile, value: unknown): readonly Finding[] =>
  Result.match(decode(value), {
    onSuccess: (frontmatter) => nameFinding(skill, frontmatter.name),
    onFailure: (issue) => [
      findingOf(
        skill,
        `Only name, description and the Claude Code fields disable-model-invocation, argument-hint and allowed-tools are allowed. ${Str.replaceAll("\n", " ")(SchemaIssue.makeFormatterDefault()(issue.issue))}`,
      ),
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

import type { RuleContext } from "@r_masseater/y8/rules";
import { Option, Result, Schema, SchemaIssue, String as Str, pipe } from "effect";

import { DocumentFrontmatterSchema, FRONTMATTER_LINE, FrontmatterSchema } from "#/skill/index.ts";

import type { Finding } from "./finding.ts";

const decode = Schema.decodeUnknownResult(FrontmatterSchema, {
  onExcessProperty: "error",
  errors: "all",
});

const decodeDocument = Schema.decodeUnknownResult(DocumentFrontmatterSchema, {
  onExcessProperty: "error",
  errors: "all",
});

const formatIssue = SchemaIssue.makeFormatterDefault();

const NO_FRONTMATTER =
  "SKILL.md must start with frontmatter, valid YAML that holds name and description.";
const ALLOWED =
  "Only name, description and the Claude Code fields disable-model-invocation, argument-hint and allowed-tools are allowed.";

const nameFindings = (directory: string, name: string): readonly Finding[] =>
  pipe(
    Option.liftPredicate(name, (given) => given !== directory),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (given): readonly Finding[] => [
        {
          rule: "name-matches-directory",
          line: FRONTMATTER_LINE,
          message: `name "${given}" must equal the directory name "${directory}".`,
        },
      ],
    }),
  );

const decodedFindings = (directory: string, value: unknown): readonly Finding[] =>
  Result.match(decode(value), {
    onSuccess: (frontmatter) => nameFindings(directory, frontmatter.name),
    onFailure: (error) => [
      {
        rule: "frontmatter",
        line: FRONTMATTER_LINE,
        message: `${ALLOWED} ${Str.replaceAll("\n", " ")(formatIssue(error.issue))}`,
      },
    ],
  });

/** @internal */
export const checkFrontmatter = (context: RuleContext, directory: string): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: () => [{ rule: "frontmatter", line: FRONTMATTER_LINE, message: NO_FRONTMATTER }],
    onSome: (value) => decodedFindings(directory, value),
  });

const DOCUMENT_ALLOWED =
  "The frontmatter of a use case or a reference holds description, and metadata.keywords when the use case has search words.";
const NO_DOCUMENT_FRONTMATTER =
  "A use case or a reference must start with frontmatter, valid YAML that holds description.";

const decodedDocumentFindings = (value: unknown): readonly Finding[] =>
  pipe(
    Result.getFailure(decodeDocument(value)),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (error): readonly Finding[] => [
        {
          rule: "document-frontmatter",
          line: FRONTMATTER_LINE,
          message: `${DOCUMENT_ALLOWED} ${Str.replaceAll("\n", " ")(formatIssue(error.issue))}`,
        },
      ],
    }),
  );

/** @internal */
export const checkDocumentFrontmatter = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: () => [
      { rule: "document-frontmatter", line: FRONTMATTER_LINE, message: NO_DOCUMENT_FRONTMATTER },
    ],
    onSome: decodedDocumentFindings,
  });

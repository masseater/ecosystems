import { isPublished } from "@r_masseater/y8";
import { Array as Arr, Option, Result, Schema, SchemaIssue, String as Str, pipe } from "effect";

import type { RuleContext } from "#/check-agent-documents/y8-types.ts";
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

/** @hime5 mdlct.check-frontmatter.no-frontmatter */
const NO_FRONTMATTER =
  "SKILL.md must start with frontmatter, valid YAML that holds name and description.";

/** @hime5 mdlct.check-frontmatter.allowed */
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

/** @hime5 mdlct.check-frontmatter.use-case-allowed */
const USE_CASE_ALLOWED =
  "The frontmatter of a use case, and of a reference in a package that is not published, holds description, and metadata.keywords when the document has search words.";

/** @hime5 mdlct.check-frontmatter.no-use-case-frontmatter */
const NO_USE_CASE_FRONTMATTER =
  "A use case, and a reference in a package that is not published, must start with frontmatter, valid YAML that holds description.";

/** @hime5 mdlct.check-frontmatter.reference-frontmatter */
const REFERENCE_FRONTMATTER =
  "A file under references/ in a published package is plain Markdown without frontmatter, as TanStack Intent requires.";

/** @hime5 mdlct.check-frontmatter.reference */
const SKILLS_DIR = "skills";

/** @hime5 mdlct.check-frontmatter.references-dir */
const REFERENCES_DIR = "references";

/** @hime5 mdlct.check-frontmatter.skill-name-offset */
const ONE = 1;

/** @hime5 mdlct.check-frontmatter.references-offset */
const TWO = 2;

const isReferencePath = (filename: string): boolean => {
  const parts = Str.split(filename, "/");
  return Option.exists(
    Arr.findFirstIndex(parts, (part) => part === SKILLS_DIR),
    (index) =>
      parts.length > index + TWO &&
      Option.contains(Arr.get(parts, index + TWO), REFERENCES_DIR) &&
      Option.exists(Arr.get(parts, index + ONE), Str.isNonEmpty),
  );
};

const decodedUseCaseFindings = (value: unknown): readonly Finding[] =>
  pipe(
    Result.getFailure(decodeDocument(value)),
    Option.match({
      onNone: (): readonly Finding[] => [],
      onSome: (error): readonly Finding[] => [
        {
          rule: "document-frontmatter",
          line: FRONTMATTER_LINE,
          message: `${USE_CASE_ALLOWED} ${Str.replaceAll("\n", " ")(formatIssue(error.issue))}`,
        },
      ],
    }),
  );

const checkUseCase = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: () => [
      { rule: "document-frontmatter", line: FRONTMATTER_LINE, message: NO_USE_CASE_FRONTMATTER },
    ],
    onSome: decodedUseCaseFindings,
  });

const checkReference = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: (): readonly Finding[] => [],
    onSome: (): readonly Finding[] => [
      { rule: "document-frontmatter", line: FRONTMATTER_LINE, message: REFERENCE_FRONTMATTER },
    ],
  });

const isPublishedReference = (context: RuleContext): boolean =>
  isReferencePath(context.filename) &&
  pipe(
    Option.fromNullishOr(context.manifestOf(context.filename)),
    Option.exists((manifest) => isPublished(manifest.data)),
  );

/** @internal */
export const checkDocumentFrontmatter = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.liftPredicate(context, isPublishedReference), {
    onNone: () => checkUseCase(context),
    onSome: () => checkReference(context),
  });

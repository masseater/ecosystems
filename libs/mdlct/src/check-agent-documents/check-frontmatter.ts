import { isPublished } from "@r_masseater/y8/rules";
import type { RuleContext } from "@r_masseater/y8/rules";
import { Option, Result, Schema, SchemaIssue, String as Str, pipe } from "effect";

import { DocumentFrontmatterSchema, FRONTMATTER_LINE, FrontmatterSchema } from "#/skill/index.ts";

import type { Finding } from "./finding.ts";

/** Validates SKILL.md frontmatter, rejecting unknown keys and collecting every issue. */
const decode = Schema.decodeUnknownResult(FrontmatterSchema, {
  onExcessProperty: "error",
  errors: "all",
});

/**
 * Validates the frontmatter of a use case document, rejecting unknown keys and collecting every
 * issue.
 */
const decodeDocument = Schema.decodeUnknownResult(DocumentFrontmatterSchema, {
  onExcessProperty: "error",
  errors: "all",
});

/** Turns a validation failure into readable text for a finding. */
const formatIssue = SchemaIssue.makeFormatterDefault();

/**
 * Message for a SKILL.md that does not open with frontmatter.
 * @hime5 mdlct.check-frontmatter.no-frontmatter
 */
const NO_FRONTMATTER =
  "SKILL.md must start with frontmatter, valid YAML that holds name and description.";

/**
 * Message listing the keys SKILL.md frontmatter may hold.
 * @hime5 mdlct.check-frontmatter.allowed
 */
const ALLOWED =
  "Only name, description and the Claude Code fields disable-model-invocation, argument-hint and allowed-tools are allowed.";

/** Reports a skill whose name differs from its directory. */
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

/** Checks decoded SKILL.md frontmatter, reporting validation failures or a mismatched name. */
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

/**
 * Findings about the frontmatter of a SKILL.md.
 * @internal
 */
export const checkFrontmatter = (context: RuleContext, directory: string): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: () => [{ rule: "frontmatter", line: FRONTMATTER_LINE, message: NO_FRONTMATTER }],
    onSome: (value) => decodedFindings(directory, value),
  });

/**
 * Message listing the keys a use case's frontmatter may hold.
 * @hime5 mdlct.check-frontmatter.use-case-allowed
 */
const USE_CASE_ALLOWED =
  "The frontmatter of a use case, and of a reference in a package that is not published, holds description, and metadata.keywords when the document has search words.";

/**
 * Message for a use case, or a reference of an unpublished package, that does not open with frontmatter.
 * @hime5 mdlct.check-frontmatter.no-use-case-frontmatter
 */
const NO_USE_CASE_FRONTMATTER =
  "A use case, and a reference in a package that is not published, must start with frontmatter, valid YAML that holds description.";

/**
 * Message for a reference file of a published package that has frontmatter, which TanStack Intent forbids.
 * @hime5 mdlct.check-frontmatter.reference-frontmatter
 */
const REFERENCE_FRONTMATTER =
  "A file under references/ in a published package is plain Markdown without frontmatter, as TanStack Intent requires.";

/**
 * Path of a file under a skill's references folder.
 * @hime5 mdlct.check-frontmatter.reference
 */
const REFERENCE = /(?:^|\/)skills\/[^/]+\/references\//u;

/** Reports validation failures of a use case's frontmatter. */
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

/** Requires a use case to open with valid frontmatter. */
const checkUseCase = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: () => [
      { rule: "document-frontmatter", line: FRONTMATTER_LINE, message: NO_USE_CASE_FRONTMATTER },
    ],
    onSome: decodedUseCaseFindings,
  });

/** Forbids frontmatter in a reference file. */
const checkReference = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.fromNullishOr(context.frontmatter), {
    onNone: (): readonly Finding[] => [],
    onSome: (): readonly Finding[] => [
      { rule: "document-frontmatter", line: FRONTMATTER_LINE, message: REFERENCE_FRONTMATTER },
    ],
  });

/** Tells whether a file is a reference of a skill in a package published to npm, where TanStack Intent forbids frontmatter. */
const isPublishedReference = (context: RuleContext): boolean =>
  REFERENCE.test(context.filename) &&
  pipe(
    Option.fromNullishOr(context.manifestOf(context.filename)),
    Option.exists((manifest) => isPublished(manifest.data)),
  );

/**
 * Findings about the frontmatter of a skill's use case or reference document, chosen by its path.
 * @internal
 */
export const checkDocumentFrontmatter = (context: RuleContext): readonly Finding[] =>
  Option.match(Option.liftPredicate(context, isPublishedReference), {
    onNone: () => checkUseCase(context),
    onSome: () => checkReference(context),
  });

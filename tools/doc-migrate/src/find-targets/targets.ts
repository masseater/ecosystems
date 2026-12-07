import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { checkRepository } from "@r_masseater/ya145";
import { Array as Arr, Effect, Schema, pipe } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** What a definition still lacks: a description in its JSDoc, or the concept tag of its value. */
export type Need = "doc" | "tag";

/** A definition that a check reports, by its file relative to the repository and the line it starts at. */
export interface Target {
  readonly file: string;
  readonly line: number;
  readonly need: Need;
}

/**
 * The lint rules that report a definition without a described JSDoc.
 * @ya145 doc-migrate.doc-rule
 */
const DOC_RULES: ReadonlySet<string> = new Set([
  "jsdoc-js(require-jsdoc)",
  "jsdoc-js(require-description)",
]);

/**
 * The ya145 rule that reports a module constant without a concept tag.
 * @ya145 doc-migrate.tag-rule
 */
const TAG_RULE = "concept-tag";

/**
 * Where a lint finding starts.
 * @ya145 doc-migrate.lint-label
 */
const LintLabel = Schema.Struct({ span: Schema.Struct({ line: Schema.Int }) });

/**
 * One finding of the JSON report of `vp lint --format json`.
 * @ya145 doc-migrate.lint-diagnostic
 */
const LintDiagnostic = Schema.Struct({
  code: Schema.optional(Schema.String),
  filename: Schema.String,
  labels: Schema.Array(LintLabel),
});

/**
 * The JSON report of `vp lint --format json`.
 * @ya145 doc-migrate.lint-report
 */
const LintReport = Schema.Struct({ diagnostics: Schema.Array(LintDiagnostic) });

/**
 * Reads the lint report out of the standard output of `vp lint`.
 * @ya145 doc-migrate.decode-lint-report
 */
const decodeLintReport = Schema.decodeUnknownEffect(Schema.fromJsonString(LintReport));

/**
 * The command that reports every lint finding of a repository as JSON.
 * @ya145 doc-migrate.lint-command
 */
const LINT_ARGS = ["lint", "--format", "json"];

/** Lists the definitions that the lint of the repository reports for a missing description. */
const docTargetsIn = Effect.fn("docTargetsIn")(function* docTargetsIn(root: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner.string(
    ChildProcess.make("vp", LINT_ARGS, { cwd: root, stderr: "inherit" }),
  );
  const report = yield* decodeLintReport(output);
  return pipe(
    report.diagnostics,
    Arr.filter(({ code }) => DOC_RULES.has(code ?? "")),
    Arr.flatMap(({ filename, labels }) =>
      pipe(
        labels,
        Arr.map(({ span }): Target => ({ file: filename, line: span.line, need: "doc" })),
      ),
    ),
  );
});

/** Lists the module constants that ya145 reports for a missing concept tag. */
const tagTargetsIn = Effect.fn("tagTargetsIn")(function* tagTargetsIn(root: string) {
  const files = yield* RepositoryFiles;
  const problems = yield* checkRepository(root);
  return pipe(
    problems,
    Arr.filter(({ rule }) => rule === TAG_RULE),
    Arr.map(({ file, line }): Target => ({ file: files.relative(root, file), line, need: "tag" })),
  );
});

/**
 * Lists every definition of the repository that lacks a description or a concept tag.
 * @internal
 */
export const targetsIn = Effect.fn("targetsIn")(function* targetsIn(root: string) {
  const docs = yield* docTargetsIn(root);
  const tags = yield* tagTargetsIn(root);
  return Arr.appendAll(docs, tags);
});

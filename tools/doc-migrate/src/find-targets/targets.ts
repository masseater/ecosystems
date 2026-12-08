import { checkRepository } from "@r_masseater/hime5";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Schema, pipe } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 doc-migrate.need */
export type Need = "doc" | "tag";

/** @hime5 doc-migrate.target */
export interface Target {
  readonly file: string;
  readonly line: number;
  readonly need: Need;
}

/** @hime5 doc-migrate.doc-rule */
const DOC_RULES: ReadonlySet<string> = new Set([
  "jsdoc-js(require-jsdoc)",
  "jsdoc-js(require-description)",
]);

/** @hime5 doc-migrate.tag-rule */
const TAG_RULE = "concept-tag";

/** @hime5 doc-migrate.lint-label */
const LintLabel = Schema.Struct({ span: Schema.Struct({ line: Schema.Int }) });

/** @hime5 doc-migrate.lint-diagnostic */
const LintDiagnostic = Schema.Struct({
  code: Schema.optional(Schema.String),
  filename: Schema.String,
  labels: Schema.Array(LintLabel),
});

/** @hime5 doc-migrate.lint-report */
const LintReport = Schema.Struct({ diagnostics: Schema.Array(LintDiagnostic) });

/** @hime5 doc-migrate.decode-lint-report */
const decodeLintReport = Schema.decodeUnknownEffect(Schema.fromJsonString(LintReport));

/** @hime5 doc-migrate.lint-command */
const LINT_ARGS = ["lint", "--format", "json"];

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

const tagTargetsIn = Effect.fn("tagTargetsIn")(function* tagTargetsIn(root: string) {
  const files = yield* RepositoryFiles;
  const problems = yield* checkRepository(root);
  return pipe(
    problems,
    Arr.filter(({ rule }) => rule === TAG_RULE),
    Arr.map(({ file, line }): Target => ({ file: files.relative(root, file), line, need: "tag" })),
  );
});

/** @internal */
export const targetsIn = Effect.fn("targetsIn")(function* targetsIn(root: string) {
  const docs = yield* docTargetsIn(root);
  const tags = yield* tagTargetsIn(root);
  return Arr.appendAll(docs, tags);
});

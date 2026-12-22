import { CONCEPT_TAG } from "@r_masseater/hime5/tool-name";
import { nodeRepositoryFiles } from "@r_masseater/repo-kit/node-repository-files";
import { typeScriptCompiler } from "@r_masseater/repo-kit/project";
import { Effect, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { applyAnswers } from "#/apply-answers/index.ts";
import { rewriteComments } from "#/rewrite-comments/index.ts";
import { writeBatches } from "#/write-batches/index.ts";

/** @hime5 doc-migrate.default-batch-size */
const DEFAULT_BATCH_SIZE = 120;

/** @hime5 doc-migrate.root-argument */
const root = Argument.String("root").pipe(Argument.withDescription("Repository root"));

/** @hime5 doc-migrate.extract-command */
const extract = Command.make(
  "extract",
  {
    root,
    out: Flag.String("out").pipe(Flag.withDescription("Directory to write the batch files to")),
    size: Flag.Int("size").pipe(Flag.withDefault(DEFAULT_BATCH_SIZE)),
  },
  (input) =>
    Effect.gen(function* extractBatches() {
      const path = yield* Path.Path;
      yield* writeBatches({
        root: path.resolve(input.root),
        out: path.resolve(input.out),
        size: input.size,
      });
    }).pipe(Effect.scoped),
);

/** @hime5 doc-migrate.apply-command */
const apply = Command.make(
  "apply",
  {
    root,
    from: Flag.String("from").pipe(
      Flag.withDescription("Directory of the batch and answers files"),
    ),
  },
  (input) =>
    Effect.gen(function* applyBatches() {
      const path = yield* Path.Path;
      yield* applyAnswers(path.resolve(input.root), path.resolve(input.from), CONCEPT_TAG);
    }).pipe(Effect.scoped),
);

/** @hime5 doc-migrate.rewrite-command */
const rewrite = Command.make("rewrite", { root }, (input) =>
  Effect.gen(function* rewriteDocs() {
    const path = yield* Path.Path;
    const compiler = yield* typeScriptCompiler;
    yield* rewriteComments(compiler.api, path.resolve(input.root), CONCEPT_TAG);
  }).pipe(Effect.scoped),
);

/**
 * @hime5 doc-migrate.command
 * @internal
 */
export const command = Command.make("doc-migrate").pipe(
  Command.withSubcommands([extract, apply, rewrite]),
  Command.provide(nodeRepositoryFiles),
);

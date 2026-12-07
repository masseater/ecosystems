import { CONCEPT_TAG } from "@r_masseater/ya145";
import { Effect, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { applyAnswers } from "#/apply-answers/index.ts";
import { writeBatches } from "#/write-batches/index.ts";

/**
 * How many definitions a batch holds at most when the command does not say.
 * @ya145 doc-migrate.default-batch-size
 */
const DEFAULT_BATCH_SIZE = 120;

/**
 * The repository the command works on.
 * @ya145 doc-migrate.root-argument
 */
const root = Argument.String("root").pipe(Argument.withDescription("Repository root"));

/**
 * The command that lists every reported definition and writes the batch files.
 * @ya145 doc-migrate.extract-command
 */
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

/**
 * The command that writes the answers next to the batch files back into the repository.
 * @ya145 doc-migrate.apply-command
 */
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

/**
 * The doc-migrate command and its subcommands.
 * @ya145 doc-migrate.cli
 * @internal
 */
export const cli = Command.make("doc-migrate").pipe(Command.withSubcommands([extract, apply]));

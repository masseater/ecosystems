import manifest from "@r_masseater/mdlct/package.json" with { type: "json" };
import { runMainWith } from "@r_masseater/node-repo/node-main";
import { Array as Arr, Boolean as Bool, Console, Effect, Layer, Option, Path, pipe } from "effect";
import { Argument, Command } from "effect/cli";
import { Digest } from "effect/crypto";

import {
  WaybackClient,
  archiveRepository,
  archivedLine,
  snapshotOf,
} from "#/archive-links/index.ts";
import { generateIntent } from "#/generate-intent/index.ts";

/**
 * Writes the Intent frontmatter of the skills in a packed package and reports how many it wrote.
 */
const intent = Effect.fn("intent")(function* intent(directory: string) {
  const path = yield* Path.Path;
  const written = yield* generateIntent(path.resolve(directory));
  yield* Console.log(`wrote the Intent frontmatter of ${written.length} skill(s)`);
});

/**
 * Archives the linked pages of a repository in the Wayback Machine, failing when any page could not
 * be saved.
 */
const archive = Effect.fn("archive")(function* archive(directory: string) {
  const path = yield* Path.Path;
  const found = yield* archiveRepository(snapshotOf, path.resolve(directory));
  yield* Effect.forEach(found, (entry) => Console.log(archivedLine(entry)), {
    concurrency: 1,
    discard: true,
  });
  const missing = pipe(
    found,
    Arr.filter((entry) => Option.isNone(entry.snapshot)),
  );
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(missing), {
    onTrue: () => Effect.fail(`${missing.length} page(s) could not be archived`),
    onFalse: () => Console.log(`archived ${found.length} page(s)`),
  });
});

/**
 * Positional repository directory read by the archive command, defaulting to the current one.
 * @hime5 mdlct.cli.directory-argument
 */
const directoryArgument = Argument.String("directory").pipe(
  Argument.withDescription("Repository to read (default: .)"),
  Argument.withDefault("."),
);

/**
 * Subcommand that fills in the Intent frontmatter of a packed package's skills.
 * @hime5 mdlct.cli.intent-command
 */
const intentCommand = Command.make(
  "intent",
  {
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Packed package whose skills get the Intent frontmatter"),
    ),
  },
  (input) => intent(input.directory),
);

/**
 * Subcommand that saves the pages a repository links to in the Wayback Machine.
 * @hime5 mdlct.cli.archive-command
 */
const archiveCommand = Command.make("archive", { directory: directoryArgument }, (input) =>
  archive(input.directory),
);

/**
 * Root command line that groups the archive and intent subcommands.
 * @hime5 mdlct.cli.root-command
 */
const command = Command.make("mdlct").pipe(
  Command.withSubcommands([archiveCommand, intentCommand]),
);

/**
 * Entry point of the executable that runs the command with Web Crypto digests and the Wayback
 * client.
 * @internal
 */
export const runCli = (): void => {
  command.pipe(
    Command.run({ version: manifest.version }),
    runMainWith({
      serviceName: "mdlct",
      services: Layer.mergeAll(Digest.layerWebCrypto, WaybackClient),
    }),
  );
};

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

const intent = Effect.fn("intent")(function* intent(directory: string) {
  const path = yield* Path.Path;
  const written = yield* generateIntent(path.resolve(directory));
  yield* Console.log(`wrote the Intent frontmatter of ${written.length} skill(s)`);
});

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

/** @hime5 mdlct.cli.directory-argument Positional repository directory read by the archive command, defaulting to the current one. */
const directoryArgument = Argument.String("directory").pipe(
  Argument.withDescription("Repository to read (default: .)"),
  Argument.withDefault("."),
);

/** @hime5 mdlct.cli.intent-command Subcommand that fills in the Intent frontmatter of a packed package's skills. */
const intentCommand = Command.make(
  "intent",
  {
    directory: Argument.String("directory").pipe(
      Argument.withDescription("Packed package whose skills get the Intent frontmatter"),
    ),
  },
  (input) => intent(input.directory),
);

/** @hime5 mdlct.cli.archive-command Subcommand that saves the pages a repository links to in the Wayback Machine. */
const archiveCommand = Command.make("archive", { directory: directoryArgument }, (input) =>
  archive(input.directory),
);

/** @hime5 mdlct.cli.root-command Root command line that groups the archive and intent subcommands. */
const command = Command.make("mdlct").pipe(
  Command.withSubcommands([archiveCommand, intentCommand]),
);

/** @internal */
export const runCli = (): void => {
  command.pipe(
    Command.run({ version: manifest.version }),
    runMainWith({
      serviceName: "mdlct",
      services: Layer.mergeAll(Digest.layerWebCrypto, WaybackClient),
    }),
  );
};

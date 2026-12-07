import manifest from "@r_masseater/intent-book/package.json" with { type: "json" };
import { runMain } from "@r_masseater/node-repo/node-main";
import { Array as Arr, Boolean as Bool, Console, Effect, Path, pipe } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { buildSite } from "#/build-site/index.ts";
import { expandDirectories } from "#/expand-directories.ts";
import { readBooks } from "#/read-book/index.ts";
import { writeSite } from "#/write-site/index.ts";

/**
 * Package directory used when none is given, so running the command inside a package builds its
 * book.
 * @hime5 intent-book.cli.current-directory
 */
const CURRENT_DIRECTORY = ".";

/** Gives the package directories to read, defaulting to the current one. */
const directoriesOf = (given: readonly string[]): readonly string[] =>
  Bool.match(Arr.isReadonlyArrayEmpty(given), {
    onTrue: () => [CURRENT_DIRECTORY],
    onFalse: () => given,
  });

/** Reads the skills of each package, builds the site pages and writes them to the output folder. */
const build = Effect.fn("build")(function* build(input: {
  readonly directories: readonly string[];
  readonly out: string;
  readonly base: string;
  readonly landing: boolean;
}) {
  const path = yield* Path.Path;
  const directories = yield* expandDirectories(directoriesOf(input.directories));
  const resolved = pipe(
    directories,
    Arr.map((directory) => path.resolve(directory)),
  );
  const { books, skipped } = yield* readBooks(resolved);
  const files = yield* buildSite({ books, base: input.base, landing: input.landing });
  yield* Bool.match(Arr.isReadonlyArrayNonEmpty(skipped), {
    onTrue: () => Console.log(`skipped (no skills): ${Arr.join(skipped, ", ")}`),
    onFalse: () => Effect.void,
  });
  yield* writeSite(path.resolve(input.out), files);
  yield* Console.log(`${books.length} package(s), ${files.length} files -> ${input.out}`);
});

/**
 * intent-book command line: package directories or globs, the output folder and whether to write a
 * landing page.
 * @hime5 intent-book.cli.command
 */
const command = Command.make(
  "intent-book",
  {
    directories: Argument.String("package").pipe(
      Argument.withDescription(
        "Directory of an npm package that ships skills/, or a glob pattern for several (default: .)",
      ),
      Argument.variadic(),
    ),
    out: Flag.String("out").pipe(
      Flag.withDescription("Directory to write the site to"),
      Flag.withDefault("book"),
    ),
    noLanding: Flag.Boolean("no-landing").pipe(
      Flag.withDescription(
        "Do not write index.html at the root, for a site that is copied into another site",
      ),
      Flag.withDefault(false),
    ),
  },
  (input) =>
    build({
      directories: input.directories,
      out: input.out,
      base: "/",
      landing: !input.noLanding,
    }),
);

/**
 * Runs the intent-book command line as the process entry point.
 * @internal
 */
export const runCli = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("intent-book"));
};

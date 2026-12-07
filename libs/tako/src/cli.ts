import { runMain } from "@r_masseater/node-repo/node-main";
import manifest from "@r_masseater/tako/package.json" with { type: "json" };
import { Console, Effect, FileSystem, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { failWith } from "#/errors.ts";
import { FORMATS, THEMES } from "#/figure/index.ts";
import type { Format } from "#/figure/index.ts";

import { renderFigure } from "./render.ts";

/**
 * Figure format written when the render command is given none.
 * @hime5 tako.cli.default-format
 */
const DEFAULT_FORMAT: Format = "svg";

/**
 * Renders the themes one after another rather than in parallel.
 * @hime5 tako.cli.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/** Draws a Typst figure once per theme and writes each next to the source file. */
const writeFigures = Effect.fn("tako.render")(function* writeFigures(input: {
  readonly file: string;
  readonly format: Format;
}) {
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;
  const { file, format } = input;
  const stem = path.join(path.dirname(file), path.basename(file, path.extname(file)));
  yield* Effect.forEach(
    THEMES,
    (theme) =>
      Effect.gen(function* writeFigure() {
        const output = yield* Effect.tryPromise({
          try: () => renderFigure({ file, theme, format }),
          catch: failWith,
        });
        const target = `${stem}.${theme}.${format}`;
        yield* fileSystem.writeFile(target, output);
        yield* Console.log(target);
      }),
    SEQUENTIAL,
  );
});

/**
 * Subcommand that draws a figure file in every theme in the chosen format.
 * @hime5 tako.cli.render-command
 */
const render = Command.make(
  "render",
  {
    file: Argument.String("file").pipe(Argument.withDescription("The .typ file to draw")),
    format: Flag.Literals("format", FORMATS).pipe(
      Flag.withDescription("The file format to write"),
      Flag.withDefault(DEFAULT_FORMAT),
    ),
  },
  writeFigures,
).pipe(Command.withDescription("Draws the figure next to the file, once for each theme"));

/**
 * Root command line that holds the render subcommand.
 * @hime5 tako.cli.root-command
 */
const tako = Command.make("tako").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([render]),
);

/** Entry point of the executable that runs the root command with the Node runtime. */
export const runCli = (): void => {
  tako.pipe(Command.run({ version: manifest.version }), runMain("tako"));
};

import { runMain } from "@r_masseater/node-repo/node-main";
import { guideOf } from "@r_masseater/quorvane";
import manifest from "@r_masseater/tako/package.json" with { type: "json" };
import { Console, Effect, FileSystem, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { failWith } from "#/errors.ts";
import { FORMAT, FORMATS, THEMES } from "#/figure/index.ts";
import type { Format } from "#/figure/index.ts";
import { tako } from "#/language/index.ts";

import { renderFigure } from "./render.ts";

/** @hime5 tako.cli.default-format */
const DEFAULT_FORMAT: Format = FORMAT.svg;

/** @hime5 tako.cli.draft-extension */
const DRAFT_EXTENSION = ".draft.ts";

/** @hime5 tako.cli.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

const writeFigures = Effect.fn(function* writeFigures(input: {
  readonly file: string;
  readonly format: Format;
}) {
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;
  const { file, format } = input;
  const stem = path.join(path.dirname(file), path.basename(file, DRAFT_EXTENSION));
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

/** @hime5 tako.cli.render-command */
const render = Command.make(
  "render",
  {
    file: Argument.String("file").pipe(Argument.withDescription("The draft to draw")),
    format: Flag.Literals("format", FORMATS).pipe(
      Flag.withDescription("The file format to write"),
      Flag.withDefault(DEFAULT_FORMAT),
    ),
  },
  writeFigures,
).pipe(Command.withDescription("Draws the figure next to the file, once for each theme"));

/** @hime5 tako.cli.guide-command */
const guide = Command.make("guide", {}, () => guideOf(tako).pipe(Effect.flatMap(Console.log))).pipe(
  Command.withDescription("Prints how to write a draft"),
);

/** @hime5 tako.cli.root-command */
const command = Command.make("tako").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([render, guide]),
);

export const runCli = (): void => {
  command.pipe(Command.run({ version: manifest.version }), runMain("tako"));
};

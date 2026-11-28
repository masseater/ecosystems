import { runMain } from "@effect/platform-node/NodeRuntime";
import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import manifest from "@r_masseater/tako/package.json" with { type: "json" };
import { Console, Effect, FileSystem, Option, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { FORMATS, THEMES } from "#/entities/figure/index.ts";
import type { Format, Theme } from "#/entities/figure/index.ts";
import { failWith } from "#/shared/lib/errors.ts";

import { renderFigure } from "./render.ts";

const DEFAULT_FORMAT: Format = "svg";
const SEQUENTIAL = { concurrency: 1 } as const;

const writeFigures = Effect.fn("tako.render")(function* writeFigures(input: {
  readonly file: string;
  readonly theme: Option.Option<Theme>;
  readonly format: Format;
}) {
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;
  const { file, format } = input;
  const themes = Option.match(input.theme, {
    onNone: (): readonly Theme[] => THEMES,
    onSome: (theme): readonly Theme[] => [theme],
  });
  const stem = path.join(path.dirname(file), path.basename(file, path.extname(file)));
  yield* Effect.forEach(
    themes,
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

const render = Command.make(
  "render",
  {
    file: Argument.String("file").pipe(Argument.withDescription("The .typ file to draw")),
    theme: Flag.Literals("theme", THEMES).pipe(
      Flag.withDescription("Draw only this theme (default: both)"),
      Flag.optional,
    ),
    format: Flag.Literals("format", FORMATS).pipe(
      Flag.withDescription("The file format to write"),
      Flag.withDefault(DEFAULT_FORMAT),
    ),
  },
  writeFigures,
).pipe(Command.withDescription("Draws the figure next to the file, once for each theme"));

const tako = Command.make("tako").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([render]),
);

export const runCli = (): void => {
  runMain(Command.run(tako, { version: manifest.version }).pipe(Effect.provide(nodeServices)));
};

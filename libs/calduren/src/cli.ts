import manifest from "@r_masseater/calduren/package.json" with { type: "json" };
import { guideOf } from "@r_masseater/quorvane";
import { Console, Effect, Path, Schema } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { calduren } from "#/outline/index.ts";
import { writeSite } from "#/site/index.ts";
import { writePreview, writeSlides } from "#/slides/index.ts";

/** @hime5 calduren.cli.indent */
const INDENT = 2;

const encodePretty = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown, { space: INDENT }));

const printed = (result: unknown): Effect.Effect<void, Schema.SchemaError> =>
  encodePretty(result).pipe(Effect.flatMap(Console.log));

/** @hime5 calduren.cli.outline-argument */
const outline = Argument.String("outline").pipe(
  Argument.withDescription("The outline file; its pages are relative to its folder"),
);

/** @hime5 calduren.cli.out-argument */
const out = Argument.String("out").pipe(Argument.withDescription("The folder to write to"));

/** @hime5 calduren.cli.pages-command */
const pages = Command.make(
  "pages",
  { outline, out },
  Effect.fn(function* buildPages(input) {
    const path = yield* Path.Path;
    const written = yield* writeSite(path.resolve(input.outline), path.resolve(input.out));
    yield* printed(written);
  }),
).pipe(Command.withDescription("Builds a documentation site from Markdown pages"));

/** @hime5 calduren.cli.slides-command */
const slides = Command.make(
  "slides",
  {
    outline,
    out,
    pdf: Flag.Boolean("pdf").pipe(
      Flag.withDescription("Also write slides.pdf"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* buildSlides(input) {
    const path = yield* Path.Path;
    const written = yield* writeSlides(
      path.resolve(input.outline),
      path.resolve(input.out),
      input.pdf,
    );
    yield* printed(written);
  }),
).pipe(Command.withDescription("Builds a single-file slide deck from HTML slides"));

/** @hime5 calduren.cli.preview-command */
const preview = Command.make(
  "preview",
  {
    outline,
    png: Argument.String("png").pipe(Argument.withDescription("The PNG to write")),
  },
  Effect.fn(function* previewSlides(input) {
    const path = yield* Path.Path;
    yield* writePreview(path.resolve(input.outline), path.resolve(input.png));
  }),
).pipe(Command.withDescription("Draws every slide of a deck as tiles in one PNG"));

/** @hime5 calduren.cli.guide-command */
const guide = Command.make("guide", {}, () =>
  guideOf(calduren).pipe(Effect.flatMap(Console.log)),
).pipe(Command.withDescription("Prints how to write an outline"));

/**
 * @hime5 calduren.cli.root-command
 * @internal
 */
export const command = Command.make("calduren").pipe(
  Command.withDescription(manifest.description),
  Command.withSubcommands([pages, slides, preview, guide]),
);

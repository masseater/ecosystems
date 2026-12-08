import { it } from "@effect/vitest";
import { Effect, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { failWith } from "#/errors.ts";
import type { RenderError } from "#/errors.ts";
import { FORMAT, THEME } from "#/figure/index.ts";
import type { Format, Theme } from "#/figure/index.ts";

import { renderFigure } from "./render.ts";

/**
 * Magic bytes every PDF output must begin with.
 * @hime5 tako.test.render.pdf-header
 */
const PDF_HEADER = "%PDF";

/**
 * Turns rendered bytes into text so the SVG or PDF output can be inspected.
 * @hime5 tako.test.render.decoder
 */
const decoder = new TextDecoder();

/** Resolves a Typst fixture next to the tests to its absolute path. */
const fixture = (name: string): string => new URL(`fixtures/${name}`, import.meta.url).pathname;

/** Renders a fixture with a theme and output format and returns the output as text. */
const render = (name: string, theme: Theme, format: Format): Effect.Effect<string, RenderError> =>
  Effect.tryPromise({
    try: () => renderFigure({ file: fixture(name), theme, format }),
    catch: failWith,
  }).pipe(Effect.map((bytes) => decoder.decode(bytes)));

it.effect("a flow with a hero number renders to an SVG", () =>
  Effect.gen(function* heroFlow() {
    const svg = yield* render("hero-flow.typ", THEME.light, FORMAT.svg);

    expect(svg).toContain("<svg");
  }),
);

it.effect("the same source renders in light and dark with different backgrounds", () =>
  Effect.gen(function* bothThemes() {
    const light = yield* render("bars.typ", THEME.light, FORMAT.svg);
    const dark = yield* render("bars.typ", THEME.dark, FORMAT.svg);

    expect(light).toContain(String.raw`fill="#fff"`);
    expect(dark).toContain("#14181c");
    expect(light).not.toContain("#14181c");
  }),
);

it.effect("the PDF output starts with the PDF header", () =>
  Effect.gen(function* pdfHeader() {
    const pdf = yield* render("bars.typ", THEME.light, FORMAT.pdf);

    expect(Str.startsWith(PDF_HEADER)(pdf)).toBe(true);
  }),
);

it.effect("a kind that does not exist fails with the Typst message", () =>
  Effect.gen(function* unknownKind() {
    const failure = yield* Effect.flip(render("unknown-kind.typ", THEME.light, FORMAT.svg));

    expect(failure.message).toMatch(/stranger/v);
  }),
);

/**
 * Figure parts that must each render in both the light and the dark theme.
 * @hime5 tako.test.render.figures
 */
const FIGURES = [
  "cycle",
  "tree",
  "timeline",
  "nested",
  "fork",
  "charts",
  "sysmap",
  "isotype",
  "quadrant",
  "annotated",
] as const;

for (const figure of FIGURES) {
  it.effect(`the ${figure} part renders in both themes`, () =>
    Effect.gen(function* figureRenders() {
      const light = yield* render(`${figure}.typ`, THEME.light, FORMAT.svg);
      const dark = yield* render(`${figure}.typ`, THEME.dark, FORMAT.svg);

      expect(light).toContain("<svg");
      expect(dark).toContain("#14181c");
    }),
  );
}

/**
 * Examples shipped with the draw-infographic skill that must each render in both themes.
 * @hime5 tako.test.render.examples
 */
const EXAMPLES = [
  "annotated",
  "bars",
  "cycle",
  "flow",
  "fork",
  "funnel",
  "isotype",
  "nested",
  "quadrant",
  "sankey",
  "stacked",
  "sysmap",
  "threshold",
  "timeline",
  "tree",
  "trend",
] as const;

/** Resolves an example of the draw-infographic skill to its absolute path. */
const example = (name: string): string =>
  new URL(`../skills/draw-infographic/assets/${name}.typ`, import.meta.url).pathname;

for (const name of EXAMPLES) {
  it.effect(`the ${name} example renders in both themes`, () =>
    Effect.gen(function* exampleRenders() {
      const themes: readonly Theme[] = ["light", "dark"];
      for (const theme of themes) {
        const bytes = yield* Effect.tryPromise({
          try: () => renderFigure({ file: example(name), theme, format: FORMAT.svg }),
          catch: failWith,
        });

        expect(decoder.decode(bytes)).toContain("<svg");
      }
    }),
  );
}

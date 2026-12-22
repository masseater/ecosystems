import { it } from "@effect/vitest";
import { Effect, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { failWith } from "#/errors.ts";
import type { RenderError } from "#/errors.ts";
import type { Format, Theme } from "#/figure/index.ts";

import { renderFigure } from "./render.ts";

/** @hime5 tako.test.render.pdf-header */
const PDF_HEADER = "%PDF";

/** @hime5 tako.test.render.decoder */
const decoder = new TextDecoder();

const source = (path: string): string => new URL(path, import.meta.url).pathname;

const example = (name: string): string =>
  source(`../skills/draw-infographic/assets/${name}.draft.ts`);

const render = (file: string, theme: Theme, format: Format): Effect.Effect<string, RenderError> =>
  Effect.tryPromise({
    try: () => renderFigure({ file, theme, format }),
    catch: failWith,
  }).pipe(Effect.map((bytes) => decoder.decode(bytes)));

it.effect("a flow with a hero number renders to an SVG", () =>
  Effect.gen(function* heroFlow() {
    const svg = yield* render(example("flow"), "light", "svg");

    expect(svg).toContain("<svg");
  }),
);

it.effect("the same source renders in light and dark with different backgrounds", () =>
  Effect.gen(function* bothThemes() {
    const light = yield* render(example("bars"), "light", "svg");
    const dark = yield* render(example("bars"), "dark", "svg");

    expect(light).toContain(String.raw`fill="#fff"`);
    expect(dark).toContain("#14181c");
    expect(light).not.toContain("#14181c");
  }),
);

it.effect("the PDF output starts with the PDF header", () =>
  Effect.gen(function* pdfHeader() {
    const pdf = yield* render(example("bars"), "light", "pdf");

    expect(Str.startsWith(PDF_HEADER)(pdf)).toBe(true);
  }),
);

it.effect("a kind that does not exist fails with its position", () =>
  Effect.gen(function* unknownKind() {
    const failure = yield* Effect.flip(
      render(source("../tests/skills/draw-infographic/unknown-kind.draft.txt"), "light", "svg"),
    );

    expect(failure.message).toContain("unknown-kind.draft.txt:");
  }),
);

/** @hime5 tako.test.render.examples */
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

for (const name of EXAMPLES) {
  it.effect(`the ${name} example renders in both themes`, () =>
    Effect.gen(function* exampleRenders() {
      const themes: readonly Theme[] = ["light", "dark"];
      for (const theme of themes) {
        const bytes = yield* Effect.tryPromise({
          try: () => renderFigure({ file: example(name), theme, format: "svg" }),
          catch: failWith,
        });

        expect(decoder.decode(bytes)).toContain("<svg");
      }
    }),
  );
}

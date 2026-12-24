import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, FileSystem, String as Str, pipe } from "effect";

import { failWith } from "#/errors.ts";

import { renderFigure } from "./render.ts";

/** @hime5 tako.test.render-loops.checkpoint */
const CHECKPOINT = "drawn";

/** @hime5 tako.test.render-loops.decoder */
const decoder = new TextDecoder();

/** @hime5 tako.test.render-loops.nodes */
const NODES = Arr.join(
  Arr.map(["a", "b", "c"], (id) => `{ id: "${id}", kind: "system", body: "${id}" }`),
  ", ",
);

/** @hime5 tako.test.render-loops.arrow */
type Arrow = readonly [from: string, to: string];

const mapOf = (arrows: readonly Arrow[]): string => {
  const links = pipe(
    arrows,
    Arr.map(([from, to]) => `{ from: "${from}", to: "${to}" }`),
    Arr.join(", "),
  );
  return `import { sysmap } from "@r_masseater/tako";\nexport default sysmap({ nodes: [${NODES}], links: [${links}] });\n`;
};

/** @hime5 tako.test.render-loops.zero-bars */
const ZERO_BARS =
  'import { bars } from "@r_masseater/tako";\nexport default bars({ rows: [{ label: "a", value: 0 }] });\n';

/** @hime5 tako.test.render-loops.sources */
const SOURCES: readonly string[] = [
  mapOf([
    ["a", "b"],
    ["b", "a"],
    ["b", "c"],
  ]),
  mapOf([
    ["a", "b"],
    ["b", "c"],
    ["c", "a"],
  ]),
  mapOf([
    ["b", "a"],
    ["a", "b"],
  ]),
  ZERO_BARS,
];

const drawn = Effect.fn(function* drawn(source: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "tako-" });
  const file = `${directory}/figure.ts`;
  yield* fileSystem.writeFileString(file, source);
  const bytes = yield* Effect.tryPromise({
    try: () => renderFigure({ file, theme: "light", format: "svg" }),
    catch: failWith,
  });
  return Str.includes("<svg")(decoder.decode(bytes));
}, Effect.scoped);

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "tako.render.accepted-figures-are-drawn",
  owns: ["src/render.ts#renderFigure"],
  law: {
    statement:
      "A figure that the checks accept is drawn, also when the links of a sysmap lead back or every bar is 0.",
    authority: "skills/draw-infographic/references/parts.md",
    limits: "Three nodes, SVG in the light theme.",
  },
  histories: { enumerated: SOURCES },
  model: () => true,
  driver: (source, observe) =>
    drawn(source).pipe(
      Effect.map((isDrawn) => {
        observe(CHECKPOINT, isDrawn);
        return isDrawn;
      }),
      Effect.asVoid,
      Effect.provide(nodeFileSystem),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "an SVG", valuesIn(observations), [expected]) ?? pass,
});

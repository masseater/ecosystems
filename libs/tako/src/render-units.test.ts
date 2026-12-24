import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import {
  Array as Arr,
  Boolean as Bool,
  Effect,
  Equal,
  FileSystem,
  Option,
  Record as Rec,
  String as Str,
  pipe,
} from "effect";

import { failWith } from "#/errors.ts";

import { renderFigure } from "./render.ts";

/** @hime5 tako.test.render-units.checkpoint */
const CHECKPOINT = "drawn";

/** @hime5 tako.test.render-units.decoder */
const decoder = new TextDecoder();

/** @hime5 tako.test.render-units.glyph */
const GLYPH = /href="#(?<glyph>g[^"]+)"/gu;

/** @hime5 tako.test.render-units.bar-fill */
const BAR_FILL = "#f7e4d9";

/** @hime5 tako.test.render-units.plan */
interface Plan {
  readonly kind: "bars" | "isotype";
  readonly value: number;
  readonly unit: string;
}

/** @hime5 tako.test.render-units.drawing */
interface Drawing {
  readonly endsWith: "value" | "unit";
  readonly hasBar: boolean;
}

/** @hime5 tako.test.render-units.cases */
const CASES: readonly Readonly<{ plan: Plan; drawing: Drawing }>[] = [
  { plan: { kind: "bars", value: 12, unit: "ms" }, drawing: { endsWith: "unit", hasBar: true } },
  { plan: { kind: "bars", value: 12, unit: "$" }, drawing: { endsWith: "value", hasBar: true } },
  { plan: { kind: "bars", value: 12, unit: "US$" }, drawing: { endsWith: "value", hasBar: true } },
  { plan: { kind: "bars", value: 0, unit: "ms" }, drawing: { endsWith: "unit", hasBar: false } },
  { plan: { kind: "isotype", value: 1, unit: "k" }, drawing: { endsWith: "unit", hasBar: false } },
  {
    plan: { kind: "isotype", value: 1, unit: "€" },
    drawing: { endsWith: "value", hasBar: false },
  },
];

const drawn = Effect.fn(function* drawn({ kind, value, unit }: Plan) {
  const fileSystem = yield* FileSystem.FileSystem;
  const directory = yield* fileSystem.makeTempDirectoryScoped({ prefix: "tako-" });
  const file = `${directory}/figure.ts`;
  const row = `{ label: "a", value: ${String(value)} }`;
  yield* fileSystem.writeFileString(
    file,
    `import { ${kind} } from "@r_masseater/tako";\nexport default ${kind}({ unit: "${unit}", rows: [${row}] });\n`,
  );
  const bytes = yield* Effect.tryPromise({
    try: () => renderFigure({ file, theme: "light", format: "svg" }),
    catch: failWith,
  });
  return decoder.decode(bytes);
}, Effect.scoped);

const glyphsIn = (svg: string): readonly string[] =>
  pipe(
    Str.matchAll(GLYPH)(svg),
    Arr.fromIterable,
    Arr.map(({ groups }) =>
      pipe(
        Option.fromUndefinedOr(groups),
        Option.flatMap(Rec.get("glyph")),
        Option.getOrElse(() => ""),
      ),
    ),
  );

const lastGlyph = (svg: string): Option.Option<string> => Arr.last(glyphsIn(svg));

const drawingOf = Effect.fn(function* drawingOf(plan: Plan) {
  const svg = yield* drawn(plan);
  const plain = yield* drawn({ ...plan, unit: "" });
  const isValueLast = Equal.equals(lastGlyph(svg), lastGlyph(plain));
  return {
    endsWith: pipe(
      isValueLast,
      Bool.match({ onTrue: () => "value" as const, onFalse: () => "unit" as const }),
    ),
    hasBar: Str.includes(BAR_FILL)(svg),
  } satisfies Drawing;
});

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "tako.render.units",
  owns: ["src/render.ts#renderFigure"],
  law: {
    statement:
      "bars and isotype write the unit after the value, a unit that ends in a currency symbol before it, and draw no bar for 0.",
    authority: "skills/draw-infographic/references/parts.md",
    limits: "One row, read from the glyphs and shapes of the SVG.",
  },
  histories: { enumerated: CASES },
  model: ({ drawing }) => drawing,
  driver: ({ plan }, observe) =>
    drawingOf(plan).pipe(
      Effect.map((drawing) => {
        observe(CHECKPOINT, drawing);
        return drawing;
      }),
      Effect.asVoid,
      Effect.provide(nodeFileSystem),
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "unit and bar", valuesIn(observations), [expected]) ?? pass,
});

import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, pipe } from "effect";

import { stableSvg } from "./stable-svg.ts";

/** @hime5 tako.test.stable-svg.checkpoint */
const CHECKPOINT = "svg";

/** @hime5 tako.test.stable-svg.output */
interface Output {
  readonly glyphs: readonly string[];
  readonly fingerprint: string;
}

/** @hime5 tako.test.stable-svg.outputs */
const OUTPUTS: readonly Output[] = [
  { glyphs: ["gA", "gB", "gC"], fingerprint: "p1" },
  { glyphs: ["gC", "gA", "gB"], fingerprint: "p2+/" },
  { glyphs: ["gB", "gC", "gA"], fingerprint: "" },
];

const glyphText = (id: string): string => `<path id="${id}" d="M 0 0 Z "/>`;

const joinedGlyphs = (ids: readonly string[]): string =>
  pipe(ids, Arr.map(glyphText), Arr.join(""));

const svgOf = ({ glyphs, fingerprint }: Output): string =>
  `<svg><defs class="glyph">${joinedGlyphs(glyphs)}</defs><g data-tid="${fingerprint}" data-page="1"><use href="#gC"/></g><defs class="clip-path"></defs></svg>`;

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "tako.render.stable-svg",
  owns: ["src/render-figure/stable-svg.ts#stableSvg"],
  law: {
    statement:
      "One figure gives one SVG text, whatever order the compiler wrote the glyphs in and whatever fingerprints it gave the groups, and nothing else of the text changes.",
    authority: "skills/draw-infographic/SKILL.md",
    limits: "The parts of the output of typst.ts that changed between runs of the same source.",
  },
  histories: { enumerated: OUTPUTS },
  model: () =>
    `<svg><defs class="glyph">${joinedGlyphs(["gA", "gB", "gC"])}</defs><g data-page="1"><use href="#gC"/></g><defs class="clip-path"></defs></svg>`,
  driver: (output, observe) => {
    observe(CHECKPOINT, stableSvg(svgOf(output)));
  },
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "the same text each time", valuesIn(observations), [expected]) ?? pass,
});

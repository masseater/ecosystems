import { Record as Rec } from "effect";

import { chordBars, ruleCases } from "#/presets/rule-cases.test.support.ts";
import type { StyleTable } from "#/presets/style-table.ts";

import { bachPlugin, stylePluginOf } from "./preset.ts";

/**
 * Count of a chord change the test style makes often, so the rule accepts it.
 * @hime5 fumx.test.rare-transition.usual-count
 */
const USUAL = 9;

/**
 * Count of a chord change the test style seldom makes, so the rule reports it as rare.
 * @hime5 fumx.test.rare-transition.rare-count
 */
const RARE = 1;

/**
 * Count of the only change seen after IV, so that change is never rare.
 * @hime5 fumx.test.rare-transition.always-count
 */
const ALWAYS = 10;

/**
 * Count of the change seen after a two-chord context, too low to trust, so the rule falls back to
 * the shorter context.
 * @hime5 fumx.test.rare-transition.few-count
 */
const FEW = 2;

/**
 * Small second-order style table of chord transitions that the rare-transition cases are judged
 * against.
 * @hime5 fumx.test.rare-transition.style-table
 */
const TABLE: StyleTable = {
  name: "test style",
  source: "test",
  order: 2,
  transitions: Rec.fromEntries([
    [
      "I",
      Rec.fromEntries([
        ["IV", USUAL],
        ["V", RARE],
      ]),
    ],
    ["IV", Rec.fromEntries([["V", ALWAYS]])],
    ["V I", Rec.fromEntries([["IV", FEW]])],
  ]),
};

/**
 * Rule options: a change under 20 percent is rare, and a context needs five observations before it
 * is trusted.
 * @hime5 fumx.test.rare-transition.limits
 */
const LIMITS = { share: 0.2, seen: 5 };

ruleCases({
  plugin: stylePluginOf(TABLE),
  rule: "rare-transition",
  valid: [
    { name: "changes the style makes often", options: LIMITS, song: chordBars(["C", "F", "G"]) },
    {
      name: "a chord after a context the style has never seen",
      options: LIMITS,
      song: chordBars(["Am", "Dm", "Em", "Am"]),
    },
  ],
  invalid: [
    {
      name: "a change the style rarely makes",
      options: LIMITS,
      song: chordBars(["C", "G", "C", "F"]),
      errors: ["6:9 I → V is rare in test style (10%)"],
    },
    {
      name: "a change the style never makes",
      options: LIMITS,
      song: chordBars(["C", "Am", "F", "G", "C"]),
      errors: ["6:9 I → VIm is rare in test style (0%)"],
    },
    {
      name: "a change judged by the shorter context when the longer one is seen too rarely",
      options: LIMITS,
      song: chordBars(["F", "G", "C", "G", "C", "F"]),
      errors: ["14:9 I → V is rare in test style (10%)"],
    },
  ],
});

ruleCases({
  plugin: bachPlugin,
  rule: "rare-transition",
  valid: [
    { name: "an authentic cadence", song: chordBars(["C", "F", "G", "C"]) },
    { name: "a ii–V–I", song: chordBars(["C", "Dm", "G7", "C"]) },
  ],
  invalid: [
    {
      name: "a dominant seventh that falls back to ii, which Bach never wrote after I–V7",
      song: chordBars(["C", "F", "G", "C", "G7", "Dm"]),
      errors: ["22:9 V I V7 → IIm is rare in Bach chorales (0%)"],
    },
  ],
});

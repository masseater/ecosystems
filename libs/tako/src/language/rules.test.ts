import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, Effect, Result, String as Str, pipe } from "effect";

import { readFigure } from "./index.ts";

/** @hime5 tako.test.rules.checkpoint */
const CHECKPOINT = "problems";

/** @hime5 tako.test.rules.file */
const FILE = "figure.ts";

/** @hime5 tako.test.rules.written */
interface Written {
  readonly part: string;
  readonly body: string;
  readonly problems: readonly string[];
}

/** @hime5 tako.test.rules.two-nodes */
const TWO_NODES =
  'nodes: [{ id: "a", kind: "system", body: "A" }, { id: "b", kind: "system", body: "B" }]';

/** @hime5 tako.test.rules.figures */
const FIGURES: readonly Written[] = [
  {
    part: "sysmap",
    body: `${TWO_NODES}, links: [{ from: "a", to: "b" }, { from: "b", to: "a" }]`,
    problems: [],
  },
  {
    part: "sysmap",
    body: `${TWO_NODES}, links: [{ from: "a", to: "a" }, { from: "a", to: "c" }]`,
    problems: ['no-loops this link joins "a" to itself', 'known-names no node is called "c"'],
  },
  {
    part: "sysmap",
    body: 'nodes: [{ id: "a", kind: "data", body: "A" }, { id: "a", kind: "data", body: "B" }], links: []',
    problems: ['unique-names another node is already called "a"'],
  },
  {
    part: "sankey",
    body: 'nodes: [{ name: "a" }, { name: "b" }, { name: "c" }], flows: [{ from: "a", to: "b", value: 3 }, { from: "b", to: "c", value: 2 }, { from: "c", to: "a", value: 1 }]',
    problems: ['no-loops this flow leads back to "a"'],
  },
  {
    part: "sankey",
    body: 'nodes: [{ name: "a" }, { name: "b" }, { name: "c" }], flows: [{ from: "a", to: "b", value: 3 }, { from: "a", to: "c", value: 2 }, { from: "b", to: "c", value: 1 }]',
    problems: [],
  },
  {
    part: "trend",
    body: 'labels: ["1", "2"], series: [{ name: "s", values: [-1, 2] }, { name: "t", values: [1] }]',
    problems: ["one-value-for-each-label 1 values for 2 labels"],
  },
  {
    part: "flow",
    body: 'nodes: [{ kind: "data", body: "A" }], hero: { big: "1", caption: "c", to: 1 }',
    problems: ["hero-target no node has the index 1"],
  },
  {
    part: "bars",
    body: 'rows: [{ label: "a", value: 5 }, { label: "b", value: 7 }], limit: { value: 8, label: "l" }, max: 6',
    problems: ["within-max 7 is more than max, 6", "within-max 8 is more than max, 6"],
  },
];

const sourceOf = ({ part, body }: Written): string =>
  `import { ${part} } from "@r_masseater/tako";\nexport default ${part}({ ${body} });\n`;

const problemsOf = (message: string): readonly string[] =>
  pipe(
    Str.split("\n")(message),
    Arr.map((line) => pipe(line, Str.split(" tako/"), Arr.lastNonEmpty)),
  );

const valuesIn = (observations: readonly Observation[]): readonly unknown[] =>
  pipe(
    observations,
    Arr.map(({ value }) => value),
  );

oracleProperty({
  id: "tako.language.drawable-figures",
  owns: ["src/language/rules.ts#RULES"],
  law: {
    statement:
      "Reading a figure reports every reference, repeated name, loop, uneven series and value that its part cannot draw as written, and nothing else.",
    authority: "skills/draw-infographic/references/parts.md",
    limits: "One or two problems in a figure, not the values that the schema refuses.",
  },
  histories: { enumerated: FIGURES },
  model: ({ problems }) => problems,
  driver: (written, observe) =>
    readFigure(sourceOf(written), FILE).pipe(
      Effect.result,
      Effect.map((read) => {
        observe(
          CHECKPOINT,
          Result.match(read, {
            onSuccess: () => [],
            onFailure: ({ message }) => problemsOf(message),
          }),
        );
        return read;
      }),
      Effect.asVoid,
      Effect.runPromise,
    ),
  check: (_plan, observations, expected) =>
    differs(CHECKPOINT, "the problems of the figure", valuesIn(observations), [expected]) ?? pass,
});

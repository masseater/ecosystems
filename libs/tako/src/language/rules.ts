import type { checkDraft } from "@r_masseater/quorvane";
import { Array as Arr, Match, Option, pipe } from "effect";

import type { Figure } from "#/vocabulary/index.ts";

type Rule = Parameters<typeof checkDraft<Figure>>[0]["rules"][number];
type Violation = ReturnType<Rule["check"]>[number];

/** @hime5 tako.rules.end */
interface End {
  readonly from: string;
  readonly to: string;
}

const unknownEnds = (
  field: string,
  names: readonly string[],
  ends: readonly End[],
): readonly Violation[] =>
  pipe(
    ends,
    Arr.flatMap((end, index) =>
      pipe(
        [["from", end.from] as const, ["to", end.to] as const],
        Arr.filter(([, name]) => !pipe(names, Arr.contains(name))),
        Arr.map(([side, name]) => ({
          path: [field, index, side],
          message: `no node is called "${name}"`,
        })),
      ),
    ),
  );

const namesOf = <Key extends string>(
  key: Key,
  nodes: readonly Readonly<Record<Key, string>>[],
): readonly string[] =>
  pipe(
    nodes,
    Arr.map((node) => node[key]),
  );

/** @hime5 tako.rules.known-names */
const knownNames: Rule = {
  name: "known-names",
  describe: "every from and to names a node of the same part",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("sysmap", ({ nodes, links }) => unknownEnds("links", namesOf("id", nodes), links)),
      Match.tag("sankey", ({ nodes, flows }) =>
        unknownEnds("flows", namesOf("name", nodes), flows),
      ),
      Match.orElse((): readonly Violation[] => []),
    ),
};

const repeatedNames = (key: string, names: readonly string[]): readonly Violation[] =>
  pipe(
    names,
    Arr.map((name, index) => ({ name, index })),
    Arr.filter(({ name, index }) => pipe(names, Arr.take(index), Arr.contains(name))),
    Arr.map(({ name, index }) => ({
      path: ["nodes", index, key],
      message: `another node is already called "${name}"`,
    })),
  );

/** @hime5 tako.rules.unique-names */
const uniqueNames: Rule = {
  name: "unique-names",
  describe: "in sysmap and sankey, no two nodes have the same name",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("sysmap", ({ nodes }) => repeatedNames("id", namesOf("id", nodes))),
      Match.tag("sankey", ({ nodes }) => repeatedNames("name", namesOf("name", nodes))),
      Match.orElse((): readonly Violation[] => []),
    ),
};

const reached = (ends: readonly End[], names: readonly string[]): readonly string[] => {
  const next = pipe(
    ends,
    Arr.filter(({ from }) => pipe(names, Arr.contains(from))),
    Arr.map(({ to }) => to),
    Arr.filter((name) => !pipe(names, Arr.contains(name))),
  );
  if (Arr.isReadonlyArrayEmpty(next)) {
    return names;
  }
  return reached(ends, Arr.dedupe([...names, ...next]));
};

const closesLoop = (ends: readonly End[], index: number): boolean =>
  pipe(
    Arr.get(ends, index),
    Option.exists(({ from, to }) => {
      const before = pipe(ends, Arr.take(index));
      return pipe(reached(before, [to]), Arr.contains(from));
    }),
  );

/** @hime5 tako.rules.no-loops */
const noLoops: Rule = {
  name: "no-loops",
  describe:
    "a sysmap link joins two different nodes, and the flows of a sankey never lead back to a node they came from",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("sysmap", ({ links }) =>
        pipe(
          links,
          Arr.map((link, index) => ({ link, index })),
          Arr.filter(({ link }) => link.from === link.to),
          Arr.map(({ link, index }) => ({
            path: ["links", index, "to"],
            message: `this link joins "${link.to}" to itself`,
          })),
        ),
      ),
      Match.tag("sankey", ({ flows }) =>
        pipe(
          flows,
          Arr.map((flow, index) => ({ flow, index })),
          Arr.filter(({ index }) => closesLoop(flows, index)),
          Arr.map(({ flow, index }) => ({
            path: ["flows", index, "to"],
            message: `this flow leads back to "${flow.to}"`,
          })),
        ),
      ),
      Match.orElse((): readonly Violation[] => []),
    ),
};

type Series = Extract<Figure, { readonly _tag: "trend" }>["series"];

const unevenSeries = (labels: readonly string[], series: Series): readonly Violation[] =>
  pipe(
    series,
    Arr.map(({ values }, index) => ({ values, index })),
    Arr.filter(({ values }) => values.length !== labels.length),
    Arr.map(({ values, index }) => ({
      path: ["series", index, "values"],
      message: `${String(values.length)} values for ${String(labels.length)} labels`,
    })),
  );

/** @hime5 tako.rules.one-value-for-each-label */
const oneValueForEachLabel: Rule = {
  name: "one-value-for-each-label",
  describe: "in trend and stacked, every series has one value for each label",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("trend", "stacked", ({ labels, series }) => unevenSeries(labels, series)),
      Match.orElse((): readonly Violation[] => []),
    ),
};

/** @hime5 tako.rules.first-index */
const FIRST = 0;

/** @hime5 tako.rules.hero-target */
const heroTarget: Rule = {
  name: "hero-target",
  describe: "in flow, hero.to is the index of a node, counted from 0",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("flow", ({ nodes, hero }) =>
        pipe(
          Option.fromNullishOr(hero),
          Option.flatMap(({ to }) => Option.fromNullishOr(to)),
          Option.filter((to) => to < FIRST || to >= nodes.length),
          Option.map((to) => ({
            path: ["hero", "to"],
            message: `no node has the index ${String(to)}`,
          })),
          Option.toArray,
        ),
      ),
      Match.orElse((): readonly Violation[] => []),
    ),
};

type Bars = Extract<Figure, { readonly _tag: "bars" }>;

const beyondMax = ({ rows, limit }: Bars, max: number): readonly Violation[] =>
  pipe(
    [
      ...pipe(
        rows,
        Arr.map(({ value }, index) => ({ path: ["rows", index, "value"], value })),
      ),
      ...pipe(
        Option.fromNullishOr(limit),
        Option.map(({ value }) => ({ path: ["limit", "value"], value })),
        Option.toArray,
      ),
    ],
    Arr.filter(({ value }) => value > max),
    Arr.map(({ path, value }) => ({
      path,
      message: `${String(value)} is more than max, ${String(max)}`,
    })),
  );

/** @hime5 tako.rules.within-max */
const withinMax: Rule = {
  name: "within-max",
  describe: "in bars, no value is more than max",
  check: (figure) =>
    Match.value(figure).pipe(
      Match.tag("bars", (bars) =>
        pipe(
          Option.fromNullishOr(bars.max),
          Option.match({ onNone: () => [], onSome: (max) => beyondMax(bars, max) }),
        ),
      ),
      Match.orElse((): readonly Violation[] => []),
    ),
};

/** @hime5 tako.rules.rules */
export const RULES: readonly Rule[] = [
  knownNames,
  uniqueNames,
  noLoops,
  oneValueForEachLabel,
  heroTarget,
  withinMax,
];

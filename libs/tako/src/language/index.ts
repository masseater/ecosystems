import { defineLanguage, readDraft } from "@r_masseater/quorvane";
import type { checkDraft } from "@r_masseater/quorvane";
import { Array as Arr, Effect, Match, Record as Rec, pipe } from "effect";

import { FigureSchema, partSchemas } from "#/vocabulary/index.ts";
import type { Figure } from "#/vocabulary/index.ts";

import { toTypst } from "./typst.ts";

type Rule = Parameters<typeof checkDraft<Figure>>[0]["rules"][number];
type Violation = ReturnType<Rule["check"]>[number];
type DraftError = Effect.Error<ReturnType<typeof readDraft>>;

const unknownEnds = (
  field: string,
  names: readonly string[],
  ends: readonly { readonly from: string; readonly to: string }[],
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

/** @hime5 tako.language.known-names */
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

/** @hime5 tako.language.definition */
export const tako = defineLanguage<Figure>({
  name: "tako",
  from: "@r_masseater/tako",
  nodes: partSchemas,
  roots: Rec.keys(partSchemas),
  schema: FigureSchema,
  rules: [knownNames],
  outputs: { typ: toTypst },
});

/** @hime5 tako.language.read */
export interface Read {
  readonly figure: Figure;
  readonly typst: string;
}

export const readFigure = (source: string, file: string): Effect.Effect<Read, DraftError> =>
  readDraft(tako, source, file).pipe(Effect.map((figure) => ({ figure, typst: toTypst(figure) })));

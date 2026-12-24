import { defineLanguage, readDraft } from "@r_masseater/quorvane";
import { Effect, Record as Rec } from "effect";

import { FigureSchema, partSchemas } from "#/vocabulary/index.ts";
import type { Figure } from "#/vocabulary/index.ts";

import { RULES } from "./rules.ts";
import { toTypst } from "./typst.ts";

type DraftError = Effect.Error<ReturnType<typeof readDraft>>;

/** @hime5 tako.language.definition */
export const tako = defineLanguage<Figure>({
  name: "tako",
  from: "@r_masseater/tako",
  nodes: partSchemas,
  roots: Rec.keys(partSchemas),
  schema: FigureSchema,
  rules: RULES,
  outputs: { typ: toTypst },
});

/** @hime5 tako.language.read */
export interface Read {
  readonly figure: Figure;
  readonly typst: string;
}

export const readFigure = (source: string, file: string): Effect.Effect<Read, DraftError> =>
  readDraft(tako, source, file).pipe(Effect.map((figure) => ({ figure, typst: toTypst(figure) })));

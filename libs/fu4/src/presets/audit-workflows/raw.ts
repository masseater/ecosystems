import { Array as Arr, Option, pipe } from "effect";

import type { Location } from "#/presets/audit-workflows/finding-model.ts";
import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";
import type { Spanned } from "#/presets/expression-tree/index.ts";

import { fencedInRoute, parseBare } from "./expressions.ts";
import { annotated, primary, rootLocation, spanFeature } from "./location.ts";

/** @hime5 fu4.raw.parsed-fenced */
export interface ParsedFenced {
  readonly parsed: Spanned;
  readonly start: number;
  readonly end: number;
}

export const supportsTemplates = (input: AuditInput): boolean =>
  input.kind === "workflow" || input.kind === "action";

export const parsedFenced = (input: AuditInput): readonly ParsedFenced[] =>
  pipe(
    fencedInRoute(input.document)([]),
    Arr.flatMap((fenced) =>
      pipe(
        parseBare(fenced.expr.raw),
        Option.map((parsed) => ({ parsed, start: fenced.start, end: fenced.end })),
        Option.toArray,
      ),
    ),
  );

export const spanLocation =
  (input: AuditInput) =>
  (annotation: string) =>
  (span: ParsedFenced): Location => ({
    symbolic: primary(annotated(annotation)(rootLocation(annotation))),
    concrete: spanFeature(input.document)(span),
  });

import { Array as Arr, Match, Option, pipe } from "effect";

import type { LoE } from "#/presets/audit-workflows/common-model.ts";
import { literalItems } from "#/presets/audit-workflows/common.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import type { Expansion, MatrixView } from "#/presets/audit-workflows/step.ts";
import type { Matrix, MatrixRow, MatrixValue } from "#/presets/audit-workflows/workflow-model.ts";
import { matchesPattern } from "#/presets/expression-tree/index.ts";
import type { ContextExpr } from "#/presets/expression-tree/index.ts";

import { extractAllFenced } from "./expressions.ts";
import { annotated, withKeys } from "./location.ts";

/** Flattens a matrix value into its leaf entries, each with its matrix path and location. */
const walkPath =
  (path: string, base: SymbolicLocation) =>
  (tree: MatrixValue): readonly Expansion[] =>
    Match.value(tree).pipe(
      Match.discriminatorsExhaustive("kind")({
        null: (): readonly Expansion[] => [],
        scalar: ({ text }) => [{ path, value: text, location: base }],
        array: ({ items }) =>
          pipe(
            items,
            Arr.flatMap((item, index) => walkPath(path, withKeys(index)(base))(item)),
          ),
        object: ({ entries }) =>
          pipe(
            entries,
            Arr.flatMap(([key, value]) => walkPath(`${path}.${key}`, withKeys(key)(base))(value)),
          ),
      }),
    );

/** Expands one matrix row into every value it can give its keys. */
const expand = (values: MatrixRow, base: SymbolicLocation): readonly Expansion[] =>
  pipe(
    values,
    Arr.flatMap(([key, value]) =>
      walkPath(`matrix.${key}`, annotated("this expansion")(withKeys(key)(base)))(value),
    ),
  );

/**
 * Tells whether two expansions give the same matrix path the same value, for removing excluded
 * combinations.
 */
const sameExpansion = (left: Expansion, right: Expansion): boolean =>
  left.path === right.path && left.value === right.value;

/** Turns matrix dimensions into a row, keeping an expression dimension as a single scalar. */
const dimensionRow = (
  dimensions: readonly (readonly [string, LoE<readonly MatrixValue[]>])[],
): MatrixRow =>
  pipe(
    dimensions,
    Arr.map(([key, value]): readonly [string, MatrixValue] => {
      if (value.type === "expr") {
        return [key, { kind: "scalar", text: value.raw }];
      }
      return [key, { kind: "array", items: value.value }];
    }),
  );

/**
 * Lists the values a written matrix gives each path, after exclusions and inclusions, and notes
 * parts set by expressions.
 */
const literalMatrix = (inner: Matrix, location: SymbolicLocation): MatrixView => {
  if (inner.dimensions.type === "expr") {
    return {
      location,
      expansions: [],
      indirectlyExpanded: Option.some(location),
      indirectInclusions: Option.none(),
      indirectExclusions: Option.none(),
    };
  }
  const expanded = expand(dimensionRow(inner.dimensions.value), location);
  const excluded = pipe(
    literalItems(inner.exclude),
    Arr.flatMap((row) => expand(row, withKeys("exclude")(location))),
  );
  const kept = pipe(
    expanded,
    Arr.filter(
      (each) =>
        !pipe(
          excluded,
          Arr.some((other) => sameExpansion(each, other)),
        ),
    ),
  );
  const included = pipe(
    literalItems(inner.include),
    Arr.flatMap((row, index) => expand(row, withKeys("include", index)(location))),
  );
  return {
    location,
    expansions: [...kept, ...included],
    indirectlyExpanded: Option.none(),
    indirectInclusions: Option.liftPredicate(
      withKeys("include")(location),
      () => inner.include.type === "expr",
    ),
    indirectExclusions: Option.liftPredicate(
      withKeys("exclude")(location),
      () => inner.exclude.type === "expr",
    ),
  };
};

/** Summarizes a job's matrix, which may itself be an expression whose values are unknown. */
export const matrixView =
  (matrix: LoE<Matrix>) =>
  (location: SymbolicLocation): MatrixView => {
    if (matrix.type === "expr") {
      return {
        location,
        expansions: [],
        indirectlyExpanded: Option.some(location),
        indirectInclusions: Option.none(),
        indirectExclusions: Option.none(),
      };
    }
    return literalMatrix(matrix.value, location);
  };

/** Tells whether a matrix value contains no expressions. */
export const isStaticExpansion = (expansion: Expansion): boolean =>
  Arr.isReadonlyArrayEmpty(extractAllFenced(expansion.value));

/** Tells whether some matrix values come from expressions and so cannot be known before a run. */
export const hasIndirectExpansions = (matrix: MatrixView): boolean =>
  Option.isSome(matrix.indirectlyExpanded) || Option.isSome(matrix.indirectInclusions);

/**
 * Tells whether every matrix value an expression can refer to is fixed, so it cannot inject
 * untrusted text.
 */
export const expandsToStaticValues =
  (matrix: MatrixView) =>
  (context: ContextExpr): boolean => {
    if (Option.isSome(matrix.indirectlyExpanded)) {
      return false;
    }
    return !pipe(
      matrix.expansions,
      Arr.some(
        (expansion) => matchesPattern(expansion.path)(context) && !isStaticExpansion(expansion),
      ),
    );
  };

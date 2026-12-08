import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { DockerUses, LoE } from "#/presets/audit-workflows/common-model.ts";
import { parseDocker } from "#/presets/audit-workflows/common.ts";
import { parseBare } from "#/presets/audit-workflows/expressions.ts";
import { PERSONA, SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import type {
  Confidence,
  Persona,
  SymbolicLocation,
} from "#/presets/audit-workflows/finding-model.ts";
import { annotated, keyOnly, withinText } from "#/presets/audit-workflows/location.ts";
import { hasIndirectExpansions, isStaticExpansion } from "#/presets/audit-workflows/matrix.ts";
import type { MatrixView } from "#/presets/audit-workflows/step.ts";
import { childOf, leafExpressions, matchesPattern } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Spanned } from "#/presets/expression-tree/index.ts";

/**
 * Count of leaf expressions at which the image location is used as is, without narrowing to the
 * leaf text.
 * @hime5 fu4.unpinned-images-candidates.single
 */
const SINGLE = 1;

/**
 * Possible unpinned container image finding, with its annotation, confidence, persona and related
 * places.
 */
export interface Candidate {
  readonly annotation: string;
  readonly confidence: Confidence;
  readonly persona: Persona;
  readonly location: SymbolicLocation;
  readonly related: readonly SymbolicLocation[];
}

/**
 * Rates a parsed image reference by whether it lacks a tag, floats on latest or is tagged without a
 * digest.
 */
const concrete = (
  image: DockerUses,
  location: SymbolicLocation,
  related: readonly SymbolicLocation[],
): Option.Option<Candidate> => {
  if (Str.isEmpty(image.image) || Option.isSome(image.hash)) {
    return Option.none();
  }
  const [annotation, level] = Option.match(image.tag, {
    onNone: () => ["container image is unpinned", "regular"] as const,
    onSome: (tag) => {
      if (tag === "latest") {
        return ["container image uses the floating 'latest' tag", "regular"] as const;
      }
      return ["container image is not pinned to a SHA256 hash", "pedantic"] as const;
    },
  });
  return Option.some({ annotation, confidence: "high", persona: level, location, related });
};

/** Low-confidence finding for an image whose value cannot be analyzed. */
const opaque = (location: SymbolicLocation, related: readonly SymbolicLocation[]): Candidate => ({
  annotation: "container image may be unpinned",
  confidence: SEVERITY.low,
  persona: PERSONA.regular,
  location,
  related,
});

/** Tells whether an expression reads a matrix value. */
const isMatrix = childOf("matrix");

/** Image reference, literal or expression, with the place it is written. */
export type ImageAt = readonly [LoE<DockerUses>, SymbolicLocation];

/**
 * Checks each static matrix value an image expression expands to, adding a low-confidence finding
 * when the matrix has unanalyzable combinations.
 */
const fromMatrix = (
  context: ContextExpr,
  location: SymbolicLocation,
  matrix: MatrixView,
): readonly Candidate[] => {
  const candidates = pipe(
    matrix.expansions,
    Arr.filter(
      (expansion) => matchesPattern(expansion.path)(context) && isStaticExpansion(expansion),
    ),
    Arr.flatMap((expansion) =>
      Option.toArray(
        concrete(parseDocker(expansion.value), location, [
          keyOnly(matrix.location),
          annotated(`this expansion of ${expansion.path}`)(expansion.location),
        ]),
      ),
    ),
  );
  if (!hasIndirectExpansions(matrix)) {
    return candidates;
  }
  const indirectlyExpanded = matrix.indirectlyExpanded.pipe(
    Option.toArray,
    Arr.map(annotated("indirect `matrix` adds unanalyzable combinations")),
  );
  const indirectInclusions = matrix.indirectInclusions.pipe(
    Option.toArray,
    Arr.map(annotated("`include` may add unanalyzable combinations")),
  );
  return [
    ...candidates,
    opaque(location, [
      annotated("this matrix")(keyOnly(matrix.location)),
      ...indirectlyExpanded,
      ...indirectInclusions,
    ]),
  ];
};

/**
 * Finds candidates for one leaf of an image expression, from a string literal, a matrix read or an
 * opaque value.
 */
const forLeaf = (
  leaf: Spanned,
  location: SymbolicLocation,
  matrix: Option.Option<MatrixView>,
): readonly Candidate[] => {
  const { expr } = leaf;
  if (expr.type === "literal" && expr.literal.kind === "string") {
    if (Str.isEmpty(expr.literal.value)) {
      return [];
    }
    return Option.toArray(concrete(parseDocker(expr.literal.value), location, []));
  }
  if (expr.type === "context" && isMatrix(expr)) {
    return Option.match(matrix, {
      onNone: () => [],
      onSome: (view) => fromMatrix(expr, location, view),
    });
  }
  return [opaque(location, [])];
};

/** Narrows the image location to the leaf text when the expression has more than one leaf. */
const leafLocation =
  (single: boolean, location: SymbolicLocation) =>
  (leaf: Spanned): SymbolicLocation => {
    if (single) {
      return location;
    }
    return withinText(leaf.origin.raw)(location);
  };

/**
 * Lists the unpinned image candidates of an image reference, expanding matrix reads where it can.
 */
export const candidatesOf =
  (matrix: Option.Option<MatrixView>) =>
  ([image, location]: ImageAt): readonly Candidate[] => {
    if (image.type === "literal") {
      return Option.toArray(concrete(image.value, location, []));
    }
    return Option.match(parseBare(image.raw), {
      onNone: () => [opaque(location, [])],
      onSome: (parsed) => {
        const leaves = leafExpressions(parsed);
        const single = leaves.length === SINGLE;
        return pipe(
          leaves,
          Arr.flatMap((leaf) => forLeaf(leaf, leafLocation(single, location)(leaf), matrix)),
        );
      },
    });
  };

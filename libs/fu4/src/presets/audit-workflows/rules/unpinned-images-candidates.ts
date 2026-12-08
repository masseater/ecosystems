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

/** @hime5 fu4.unpinned-images-candidates.single */
const SINGLE = 1;

/** @hime5 fu4.unpinned-images-candidates.candidate */
export interface Candidate {
  readonly annotation: string;
  readonly confidence: Confidence;
  readonly persona: Persona;
  readonly location: SymbolicLocation;
  readonly related: readonly SymbolicLocation[];
}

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

const opaque = (location: SymbolicLocation, related: readonly SymbolicLocation[]): Candidate => ({
  annotation: "container image may be unpinned",
  confidence: SEVERITY.low,
  persona: PERSONA.regular,
  location,
  related,
});

const isMatrix = childOf("matrix");

/** @hime5 fu4.unpinned-images-candidates.image-at */
export type ImageAt = readonly [LoE<DockerUses>, SymbolicLocation];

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

const leafLocation =
  (single: boolean, location: SymbolicLocation) =>
  (leaf: Spanned): SymbolicLocation => {
    if (single) {
      return location;
    }
    return withinText(leaf.origin.raw)(location);
  };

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

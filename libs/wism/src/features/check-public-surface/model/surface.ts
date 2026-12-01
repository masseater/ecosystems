import { Array as Arr, Option, Order, Record as Rec, pipe } from "effect";

import { isSliced } from "#/entities/kind/index.ts";
import { asLayer } from "#/entities/layout/index.ts";
import type { LayerPosition, Layout, Located } from "#/entities/layout/index.ts";
import type { GraphUse } from "#/shared/config/index.ts";
import type { Finding } from "#/shared/lib/finding.ts";

export const FOLD_API = "fold-public-api";

export const surfaceRules = {
  descriptions: {
    [FOLD_API]: "Exports that several places only use together are one API of their slice",
  },
  surface: [FOLD_API],
} as const;

const TEST_FILE = /\.(?:test|spec)\.(?:[a-z]+\.)*[cm]?[jt]sx?$/u;
const NAMESPACE = "*";
const REEXPORT = "<export>";
const LISTED = 4;
const SEPARATOR = "#";
const ONE = 1;
const TWO = 2;

interface Place {
  readonly key: string;
  readonly name: string;
  readonly sliced: boolean;
  readonly entry: boolean;
}

interface Hit {
  readonly use: GraphUse;
  readonly slice: Place;
  readonly consumer: Place;
  readonly declaration: string;
}

const nameOfLayer = (at: LayerPosition): string =>
  Option.match(at.slice, {
    onNone: () => at.layer,
    onSome: (slice) => `${at.layer}/${slice}`,
  });

const placeAt =
  (layout: Layout) =>
  ({ instance, position }: Located): Option.Option<Place> =>
    pipe(
      asLayer(position),
      Option.map((at): Place => {
        const layers = Option.fromNullishOr(instance.kind.layers);
        return {
          key: `${instance.dir}:${nameOfLayer(at)}`,
          name: nameOfLayer(at),
          sliced:
            Option.isSome(at.slice) && Option.exists(layers, (own) => isSliced(own)(at.layer)),
          entry: Option.exists(at.inner, (inner) => layout.isEntry(instance)(inner)),
        };
      }),
    );

const outside = (path: string): Place => ({
  key: `outside:${path}`,
  name: path,
  sliced: false,
  entry: false,
});

const placeOf =
  (layout: Layout) =>
  (path: string): Place =>
    pipe(
      layout.located(path),
      Arr.map(placeAt(layout)),
      Arr.getSomes,
      Arr.head,
      Option.getOrElse(() => outside(path)),
    );

const hitsOf = (uses: readonly GraphUse[], layout: Layout): readonly Hit[] => {
  const place = placeOf(layout);
  return pipe(
    uses,
    Arr.filter(({ from, typeOnly }) => !typeOnly && !TEST_FILE.test(from)),
    Arr.map((use): Hit => ({
      use,
      slice: place(use.target),
      consumer: place(use.from),
      declaration: `${use.from}${SEPARATOR}${use.declaration}`,
    })),
    Arr.filter(({ slice, consumer }) => slice.sliced && slice.entry && slice.key !== consumer.key),
  );
};

const plural = (count: number, word: string): string =>
  pipe(
    Option.liftPredicate(word, () => count === ONE),
    Option.match({
      onNone: () => `${count} ${word}s`,
      onSome: (single) => `${count} ${single}`,
    }),
  );

const listOf = (names: readonly string[]): string =>
  Arr.match(names, {
    onEmpty: () => "",
    onNonEmpty: (all) =>
      Arr.match(Arr.init(all).pipe(Option.getOrElse((): readonly string[] => [])), {
        onEmpty: () => Arr.headNonEmpty(all),
        onNonEmpty: (init) => `${Arr.join(init, ", ")} and ${Arr.lastNonEmpty(all)}`,
      }),
  });

const namesOf = (hits: readonly Hit[]): readonly string[] =>
  pipe(
    hits,
    Arr.map(({ use }) => use.name),
    Arr.dedupe,
  );

const declarationsOf = (hits: readonly Hit[]): readonly Hit[] =>
  Arr.dedupeWith(hits, (left, right) => left.declaration === right.declaration);

const shape = (hits: readonly Hit[]): string =>
  pipe(Arr.sort(namesOf(hits), Order.String), Arr.join(SEPARATOR));

const composes = (own: readonly Hit[]): boolean => {
  const names = namesOf(own);
  return (
    names.length >= TWO &&
    !Arr.contains(names, NAMESPACE) &&
    !pipe(
      own,
      Arr.some(({ use }) => use.declaration === REEXPORT),
    )
  );
};

const groupsOf = (hits: readonly Hit[]): readonly (readonly Hit[])[] =>
  pipe(
    hits,
    Arr.groupBy(({ declaration }) => declaration),
    Rec.values,
    Arr.filter(composes),
    Arr.groupBy(shape),
    Rec.values,
    Arr.filter((group) => group.length >= TWO),
    Arr.map(Arr.flatten),
  );

const usedOnlyBy = (hits: readonly Hit[], members: readonly Hit[]): boolean => {
  const folded = namesOf(members);
  const owners = new Set(
    pipe(
      members,
      Arr.map(({ declaration }) => declaration),
    ),
  );
  return pipe(
    hits,
    Arr.every(({ use, declaration }) => owners.has(declaration) || !Arr.contains(folded, use.name)),
  );
};

const renamedOf = (slice: string, rest: readonly string[]): string => {
  if (Arr.isReadonlyArrayEmpty(rest)) {
    return `rename ${slice}`;
  }
  if (rest.length <= LISTED) {
    return `rename ${slice} and its remaining exports (${Arr.join(rest, ", ")})`;
  }
  return `rename ${slice} and its ${rest.length} remaining exports`;
};

const messageOf = (slice: Place, hits: readonly Hit[], members: readonly Hit[]): string => {
  const folded = namesOf(members);
  const rest = Arr.difference(namesOf(hits), folded);
  const declarations = Arr.map(declarationsOf(members), ({ use }) => use.declaration);
  return `${listOf(declarations)} combine ${listOf(folded)} of ${slice.name} and nothing else uses them. Fold the combination into one API of ${slice.name}, which removes ${plural(folded.length - ONE, "public export")}, then ${renamedOf(slice.name, rest)} for what it exposes after folding.`;
};

const findingAt = (first: Hit, message: string): Finding => ({
  path: first.use.from,
  line: first.use.line,
  column: first.use.column,
  rule: FOLD_API,
  message,
});

const fold = (slice: Place, hits: readonly Hit[]): readonly Finding[] => {
  const wholeNamespace = pipe(
    hits,
    Arr.some(({ use }) => use.name === NAMESPACE),
  );
  if (wholeNamespace) {
    return [];
  }
  return pipe(
    groupsOf(hits),
    Arr.filter((members) => usedOnlyBy(hits, members)),
    Arr.flatMap((members) => {
      const message = messageOf(slice, hits, members);
      return pipe(
        declarationsOf(members),
        Arr.map((first) => findingAt(first, message)),
      );
    }),
  );
};

export const checkSurface =
  (uses: readonly GraphUse[]) =>
  (layout: Layout): readonly Finding[] =>
    pipe(
      hitsOf(uses, layout),
      Arr.groupBy(({ slice }) => slice.key),
      Rec.values,
      Arr.flatMap((hits) => fold(Arr.headNonEmpty(hits).slice, hits)),
    );

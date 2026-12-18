import { ProblemList } from "@r_masseater/repo-kit/problem";
import type { Problem } from "@r_masseater/repo-kit/problem";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, Schema, SchemaGetter, String as Str, pipe } from "effect";

import { ConceptKindSchema } from "#/concept-report.ts";

import type { FileFacts } from "./free-literals.ts";
import type { Settled, SiteOutcome } from "./overlaps.ts";
import type { Owner, OwnerScan } from "./owners.ts";

/** @hime5 hime5.facts.project-facts */
export interface ProjectFacts {
  readonly ownerScan: OwnerScan;
  readonly problems: readonly Problem[];
  readonly sites: readonly SiteOutcome[];
  readonly literals: readonly FileFacts[];
}

/** @hime5 hime5.facts.no-facts */
export const NO_FACTS: ProjectFacts = {
  ownerScan: { concepts: [], owners: [], distinctCandidates: [], valueHolders: [], problems: [] },
  problems: [],
  sites: [],
  literals: [],
};

/** @hime5 hime5.facts.key-separator */
const KEY_SEPARATOR = "#";

/** @hime5 hime5.facts.value-schema */
const ValueSchema = Schema.Union([Schema.String, Schema.Finite]);

/** @hime5 hime5.facts.values-schema */
const Values = Schema.Array(ValueSchema);

/** @hime5 hime5.facts.strings-schema */
const Strings = Schema.Array(Schema.String);

/** @hime5 hime5.facts.maybe-string-schema */
const MaybeString = Schema.OptionFromNullOr(Schema.String);

/** @hime5 hime5.facts.placed-fields */
const placedFields = {
  key: Schema.String,
  conceptId: Schema.String,
  name: Schema.String,
  file: Schema.String,
  line: Schema.Int,
  column: Schema.Int,
  packageName: MaybeString,
};

/** @hime5 hime5.facts.concept-schema */
const ConceptSchema = Schema.Struct({
  ...placedFields,
  upstream: Schema.optionalKey(Schema.Boolean),
});

/** @hime5 hime5.facts.owner-schema */
const OwnerSchema = Schema.Struct({
  ...placedFields,
  upstream: Schema.optionalKey(Schema.Boolean),
  values: Values,
  distinctReason: Schema.optionalKey(Schema.String),
  derivedFrom: Schema.optionalKey(Strings),
});

/** @hime5 hime5.facts.value-holder-schema */
const ValueHolderSchema = Schema.Struct({ ...placedFields, values: Values });

/** @hime5 hime5.facts.distinct-candidate-schema */
const DistinctCandidateSchema = Schema.Struct({
  ...placedFields,
  values: Values,
  kind: ConceptKindSchema,
  start: Schema.Int,
  end: Schema.Int,
  reason: Schema.String,
});

/** @hime5 hime5.facts.settled-schema */
const SettledSchema = Schema.Struct({
  problems: ProblemList,
  unowned: Schema.Array(
    Schema.Struct({
      file: Schema.String,
      start: Schema.Int,
      line: Schema.Int,
      column: Schema.Int,
      conceptId: MaybeString,
      values: Values,
    }),
  ),
});

/** @hime5 hime5.facts.comparison-schema */
const ComparisonSchema = Schema.Struct({
  site: Schema.Struct({
    file: Schema.String,
    line: Schema.Int,
    column: Schema.Int,
    declarationKey: MaybeString,
    conceptId: MaybeString,
  }),
  values: Values,
  excludedKeys: Strings,
});

/** @hime5 hime5.facts.project-facts-schema */
const ProjectFactsSchema = Schema.Struct({
  ownerScan: Schema.Struct({
    concepts: Schema.Array(ConceptSchema),
    owners: Schema.Array(OwnerSchema),
    distinctCandidates: Schema.Array(DistinctCandidateSchema),
    valueHolders: Schema.Array(ValueHolderSchema),
    problems: ProblemList,
  }),
  problems: ProblemList,
  sites: Schema.Array(
    Schema.Struct({
      comparison: Schema.OptionFromNullOr(ComparisonSchema),
      fallback: SettledSchema,
    }),
  ),
  literals: Schema.Array(Schema.Struct({ file: Schema.String, values: Strings, imports: Strings })),
});

/** @hime5 hime5.facts.move */
type Move = (file: string) => string;

const movedKey =
  (move: Move) =>
  (key: string): string => {
    const at = key.lastIndexOf(KEY_SEPARATOR);
    return `${move(Str.slice(0, at)(key))}${Str.slice(at)(key)}`;
  };

const movedPlaced =
  (move: Move) =>
  <Placed extends { readonly key: string; readonly file: string }>(placed: Placed): Placed => ({
    ...placed,
    key: movedKey(move)(placed.key),
    file: move(placed.file),
  });

const movedOwner =
  (move: Move) =>
  (owner: Owner): Owner => {
    const placed = movedPlaced(move)(owner);
    if (owner.derivedFrom === undefined) {
      return placed;
    }
    return { ...placed, derivedFrom: Arr.map(owner.derivedFrom, movedKey(move)) };
  };

const movedFile =
  (move: Move) =>
  <Filed extends { readonly file: string }>(filed: Filed): Filed => ({
    ...filed,
    file: move(filed.file),
  });

const movedSettled =
  (move: Move) =>
  (settled: Settled): Settled => ({
    problems: Arr.map(settled.problems, movedFile(move)),
    unowned: Arr.map(settled.unowned, movedFile(move)),
  });

const movedSite =
  (move: Move) =>
  (outcome: SiteOutcome): SiteOutcome => ({
    comparison: Option.map(outcome.comparison, (comparison) => ({
      site: {
        ...movedFile(move)(comparison.site),
        declarationKey: Option.map(comparison.site.declarationKey, movedKey(move)),
      },
      values: comparison.values,
      excludedKeys: Arr.map(comparison.excludedKeys, movedKey(move)),
    })),
    fallback: movedSettled(move)(outcome.fallback),
  });

const movedFacts =
  (move: Move) =>
  (facts: ProjectFacts): ProjectFacts => ({
    ownerScan: {
      concepts: Arr.map(facts.ownerScan.concepts, movedPlaced(move)),
      owners: Arr.map(facts.ownerScan.owners, movedOwner(move)),
      distinctCandidates: Arr.map(facts.ownerScan.distinctCandidates, movedPlaced(move)),
      valueHolders: Arr.map(facts.ownerScan.valueHolders, movedPlaced(move)),
      problems: Arr.map(facts.ownerScan.problems, movedFile(move)),
    },
    problems: Arr.map(facts.problems, movedFile(move)),
    sites: Arr.map(facts.sites, movedSite(move)),
    literals: pipe(
      facts.literals,
      Arr.map((found) => ({
        file: move(found.file),
        values: found.values,
        imports: Arr.map(found.imports, move),
      })),
    ),
  });

export const projectFactsJson = (
  root: string,
): Effect.Effect<Schema.Codec<ProjectFacts, string>, never, RepositoryFiles> =>
  Effect.gen(function* buildCodec() {
    const files = yield* RepositoryFiles;
    return Schema.fromJsonString(
      ProjectFactsSchema.pipe(
        Schema.decode({
          decode: SchemaGetter.transform(movedFacts((file) => files.resolve(root, file))),
          encode: SchemaGetter.transform(movedFacts((file) => files.relative(root, file))),
        }),
      ),
    );
  });

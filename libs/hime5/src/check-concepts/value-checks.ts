import { CANDIDATE_LIMIT, problemAt } from "@r_masseater/repo-kit/problem";
import type { Problem } from "@r_masseater/repo-kit/problem";
import { describeLibraryType } from "@r_masseater/repo-kit/project";
import type { LibraryVocabulary, Project } from "@r_masseater/repo-kit/project";
import {
  columnOf,
  importedModulesOf,
  lineOf,
  uniqueByReference,
} from "@r_masseater/repo-kit/syntax";
import { formatValues, isSubsetOf, valueKey } from "@r_masseater/repo-kit/values";
import type { Value } from "@r_masseater/repo-kit/values";
import { Array as Arr, Option, pipe } from "effect";

import { spelledValueKeysIn } from "./const-values.ts";
import { hasStringValue, unownedSiteOf } from "./duplicates.ts";
import type { Flow } from "./flows.ts";
import { NOTHING_SETTLED } from "./overlaps.ts";
import type { Settled, SiteOutcome } from "./overlaps.ts";
import {
  describeHolders,
  ownedLiteralProblems,
  ownersBehind,
  taggedTypeHoldersOf,
} from "./owner-lookup.ts";
import type { HolderSummary, OwnerLookupContext } from "./owner-lookup.ts";
import type { Owner } from "./owners.ts";
import type { ValueSite } from "./sites.ts";

/** @hime5 hime5.value-checks.value-context */
export interface ValueContext extends OwnerLookupContext {
  readonly vocabularies: readonly LibraryVocabulary[];
  readonly flows: readonly Flow[];
}

/** @hime5 hime5.value-checks.nothing-hidden */
const NOTHING_HIDDEN = 0;

/** @hime5 hime5.value-checks.minimum-set-size */
const MINIMUM_SET_SIZE = 2;

const settled = (found: Settled): SiteOutcome => ({ comparison: Option.none(), fallback: found });

const problemsOnly = (problems: readonly Problem[]): SiteOutcome =>
  settled({ problems, unowned: [] });

const selfOwnerOf = (context: ValueContext, site: ValueSite): Option.Option<Owner> =>
  Option.flatMap(site.declarationKey, context.ownerOfKey);

const comparedWithOwners = (
  site: ValueSite,
  values: readonly Value[],
  excludedKeys: readonly string[],
  fallback: Settled,
): SiteOutcome => {
  if (Option.isSome(site.distinctReason) || values.length < MINIMUM_SET_SIZE) {
    return settled(fallback);
  }
  return {
    comparison: Option.some({
      site: {
        file: site.node.getSourceFile().fileName,
        line: lineOf(site.node),
        column: columnOf(site.node),
        declarationKey: site.declarationKey,
        conceptId: site.conceptId,
      },
      values,
      excludedKeys,
    }),
    fallback,
  };
};

const holdersForDerivedSite = (
  context: ValueContext,
  site: ValueSite,
  owners: readonly Owner[],
): readonly HolderSummary[] => {
  if (Arr.isReadonlyArrayNonEmpty(owners)) {
    return owners;
  }
  return taggedTypeHoldersOf(context.checker)(site.sources);
};

const restatedLiteralProblems = (
  site: ValueSite,
  owners: readonly Owner[],
  holders: readonly HolderSummary[],
): readonly Problem[] => {
  if (Arr.isReadonlyArrayEmpty(owners)) {
    return [];
  }
  const held = pipe(
    holders,
    Arr.flatMap((holder) => holder.values),
  );
  const spelled = spelledValueKeysIn(site.node);
  const restated = pipe(
    site.values,
    Arr.filter((value) => spelled.has(valueKey(value)) && isSubsetOf([value], held)),
  );
  if (Arr.isReadonlyArrayEmpty(restated)) {
    return [];
  }
  const message = `The values ${formatValues(restated)} are owned by ${describeHolders(owners)}. Derive them from the owner instead of restating them as literals.`;
  return [problemAt({ rule: "owner-value-set", message })(site.node)];
};

const addedValuesOf = (
  values: readonly Value[],
  holders: readonly HolderSummary[],
): readonly Value[] => {
  const held = pipe(
    holders,
    Arr.flatMap((holder) => holder.values),
  );
  return pipe(
    values,
    Arr.filter((value) => !isSubsetOf([value], held)),
  );
};

const derivedOutcome =
  (context: ValueContext) =>
  (site: ValueSite): SiteOutcome => {
    const owners = uniqueByReference(
      pipe(
        site.sources,
        Arr.flatMap((source) => ownersBehind(context)(source, [])),
      ),
    );
    const holders = holdersForDerivedSite(context, site, owners);
    const added = addedValuesOf(site.values, holders);
    if (Option.isSome(selfOwnerOf(context, site))) {
      const excludedKeys = pipe(
        owners,
        Arr.map((owner) => owner.key),
      );
      return comparedWithOwners(site, added, excludedKeys, NOTHING_SETTLED);
    }
    if (Arr.isReadonlyArrayNonEmpty(holders) && Arr.isReadonlyArrayNonEmpty(added)) {
      const message = `This set adds ${formatValues(added)} to ${describeHolders(holders)}. Add the values to the owner, or register the wider set as its own concept.`;
      return problemsOnly([problemAt({ rule: "owner-extension", message })(site.node)]);
    }
    return problemsOnly(restatedLiteralProblems(site, owners, holders));
  };

const libraryCandidates =
  (context: ValueContext) =>
  (site: ValueSite): readonly string[] => {
    const flowing = Arr.dedupe(
      pipe(
        context.flows,
        Arr.filter((flow) => flow.site.node === site.node),
        Arr.map((flow) => flow.target),
      ),
    );
    if (Arr.isReadonlyArrayNonEmpty(flowing)) {
      return flowing;
    }
    if (!hasStringValue(site.values)) {
      return [];
    }
    const imported = importedModulesOf(site.node.getSourceFile());
    return Arr.dedupe(
      pipe(
        context.vocabularies,
        Arr.filter((library) => imported.includes(library.specifier)),
        Arr.filter((library) => isSubsetOf(site.values, library.vocabulary.values)),
        Arr.map((library) => describeLibraryType(library)),
      ),
    );
  };

const listCandidates = (candidates: readonly string[]): string => {
  const shown = pipe(Arr.take(candidates, CANDIDATE_LIMIT), Arr.join(", "));
  const hidden = candidates.length - CANDIDATE_LIMIT;
  if (hidden > NOTHING_HIDDEN) {
    return `${shown} and ${String(hidden)} more`;
  }
  return shown;
};

const librarySettled = (context: ValueContext, site: ValueSite): Settled => {
  const candidates = libraryCandidates(context)(site);
  if (Arr.isReadonlyArrayNonEmpty(candidates)) {
    const message = `The values ${formatValues(site.values)} restate a dependency type: ${listCandidates(candidates)}. Derive this set from the library type.`;
    return {
      problems: [problemAt({ rule: "library-value-set", message })(site.node)],
      unowned: [],
    };
  }
  return { problems: [], unowned: [unownedSiteOf(site)] };
};

const originalOutcome =
  (context: ValueContext) =>
  (site: ValueSite): SiteOutcome => {
    if (Option.isSome(site.distinctReason)) {
      return settled(NOTHING_SETTLED);
    }
    const fallback = Option.match(selfOwnerOf(context, site), {
      onNone: () => librarySettled(context, site),
      onSome: () => NOTHING_SETTLED,
    });
    return comparedWithOwners(site, site.values, [], fallback);
  };

export const siteOutcome =
  (context: ValueContext) =>
  (site: ValueSite): SiteOutcome => {
    if (Arr.isReadonlyArrayNonEmpty(site.sources)) {
      return derivedOutcome(context)(site);
    }
    return originalOutcome(context)(site);
  };

export const checkOwnedLiterals =
  (context: OwnerLookupContext) =>
  (sourceFile: Project["sourceFiles"][number]): readonly Problem[] =>
    ownedLiteralProblems(context)(sourceFile, []);

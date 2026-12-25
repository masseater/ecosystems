import { SKILL_FILE } from "@r_masseater/glossary";
import { join, joinAll, segments } from "@r_masseater/quinvaro";
import { Array as Arr, Option, pipe } from "effect";

import type { RuleContext } from "#/check-agent-documents/y8-types.ts";

/** @hime5 mdlct.skill-place.skills-directory */
const SKILLS_DIRECTORY = "skills";

/** @hime5 mdlct.skill-place.root-depth */
const ROOT_DEPTH = 2;

/**
 * @hime5 mdlct.skill-place.skill-place
 * @internal
 */
export interface SkillPlace {
  readonly root: string;
  readonly below: readonly string[];
}

const placesIn = (file: string): readonly SkillPlace[] => {
  const parts = segments(file);
  return pipe(
    parts,
    Arr.map((part, index) => ({ part, end: index + ROOT_DEPTH })),
    Arr.filter(({ part, end }) => part === SKILLS_DIRECTORY && end < parts.length),
    Arr.map(({ end }) => ({ root: joinAll(Arr.take(parts, end)), below: Arr.drop(parts, end) })),
  );
};

/** @internal */
export const skillPlaceOf = (context: RuleContext): Option.Option<SkillPlace> => {
  const places = placesIn(context.filename);
  return pipe(
    places,
    Arr.findLast(({ root }) => context.exists(join(root)(SKILL_FILE))),
    Option.orElse(() => Arr.last(places)),
  );
};

import type { SkillReference } from "./reference.ts";

/**
 * Lookup of the skills that exist, so links to skills can be checked.
 * @internal
 */
export interface SkillIndex {
  readonly hasSkill: (reference: SkillReference) => boolean;
}

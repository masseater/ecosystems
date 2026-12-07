import type { SkillReference } from "./reference.ts";

/** @internal */
export interface SkillIndex {
  readonly hasSkill: (reference: SkillReference) => boolean;
}

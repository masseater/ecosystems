import type { SkillReference } from "./reference.ts";

/**
 * @hime5 mdlct.skill-file.skill-index
 * @internal
 */
export interface SkillIndex {
  readonly hasSkill: (reference: SkillReference) => boolean;
}

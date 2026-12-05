import type { SkillReference } from "./reference.ts";

/** @internal */
export interface SkillFile {
  readonly file: string;
  readonly directory: string;
  readonly package: string;
  readonly text: string;
}

/** @internal */
export interface SkillIndex {
  readonly hasSkill: (reference: SkillReference) => boolean;
}

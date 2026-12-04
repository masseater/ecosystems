import { readSkillDocument } from "#/entities/skill/index.ts";
import type { Repository, SkillFile } from "#/entities/skill/index.ts";

import { checkFrontmatter } from "./check-frontmatter.ts";
import { checkHeadings } from "./check-headings.ts";
import { checkLinks } from "./check-links.ts";
import type { Finding } from "./finding.ts";

/** @internal */
export const checkSkill = (skill: SkillFile, repository: Repository): readonly Finding[] => {
  const document = readSkillDocument(skill.text);
  return [
    ...checkFrontmatter(skill, document),
    ...checkHeadings(skill, document),
    ...checkLinks(skill, document, repository),
  ];
};

const INDEX_SKILL = /(?:^|\/)plugins\/(?<plugin>[^/]+)\/skills\/\k<plugin>\/SKILL\.md$/u;

/** @internal */
export const isIndexSkill = (file: string): boolean => INDEX_SKILL.test(file);

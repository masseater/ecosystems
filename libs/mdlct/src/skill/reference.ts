import { SKILL_FILE } from "@r_masseater/glossary";
import { joinAll } from "@r_masseater/quinvaro";
import { Option, Schema, String as Str, pipe } from "effect";
import validate from "validate-npm-package-name";

import { SkillName } from "./frontmatter.ts";

/** @hime5 mdlct.reference.scheme */
const SCHEME = "skill:";

/** @hime5 mdlct.reference.fragment-mark */
const FRAGMENT_MARK = "#";

/** @hime5 mdlct.reference.node-modules */
const NODE_MODULES = "node_modules";

/** @hime5 mdlct.reference.skills */
const SKILLS = "skills";

/**
 * @hime5 mdlct.reference.skill-reference
 * @internal
 */
export interface SkillReference {
  readonly package: string;
  readonly skill: string;
}

const skillUrlOf = (url: string): Option.Option<URL> =>
  pipe(
    url,
    Option.liftPredicate((candidate: string) => URL.canParse(candidate)),
    Option.map((candidate) => new URL(candidate)),
    Option.filter(({ protocol }) => protocol === SCHEME),
  );

/** @internal */
export const isSkillUrl = (url: string): boolean => Option.isSome(skillUrlOf(url));

const isPackageName = (name: string): boolean => validate(name).validForNewPackages;

const isSkillName = Schema.is(SkillName);

/** @internal */
export const parseSkillUrl = (url: string): Option.Option<SkillReference> =>
  pipe(
    skillUrlOf(url),
    Option.filter(({ host, search }) => Str.isEmpty(host) && Str.isEmpty(search)),
    Option.map(({ pathname, hash }) => ({
      package: pathname,
      skill: Str.slice(FRAGMENT_MARK.length)(hash),
    })),
    Option.filter((reference) => isPackageName(reference.package) && isSkillName(reference.skill)),
  );

/** @internal */
export const keyOf = (reference: SkillReference): string =>
  `${reference.package}${FRAGMENT_MARK}${reference.skill}`;

/** @internal */
export const installedSkillFile = (reference: SkillReference): string =>
  joinAll([NODE_MODULES, reference.package, SKILLS, reference.skill, SKILL_FILE]);

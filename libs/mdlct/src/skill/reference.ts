import { Option, Record as Rec, String as Str, pipe } from "effect";

/**
 * Prefix that marks a link as pointing to an agent skill instead of a web page or file.
 * @hime5 mdlct.reference.scheme
 */
const SCHEME = "skill:";

/**
 * Shape of a link to an agent skill: an npm package name, a hash and a kebab-case skill name.
 * @hime5 mdlct.reference.pattern
 */
const REFERENCE =
  /^skill:(?<package>(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*)#(?<skill>[a-z0-9]+(?:-[a-z0-9]+)*)$/u;

/**
 * An agent skill named by a link, identified by the package that ships it and its name there.
 * @internal
 */
export interface SkillReference {
  readonly package: string;
  readonly skill: string;
}

/**
 * Tells whether a link is meant to point to an agent skill.
 * @internal
 */
export const isSkillUrl = (url: string): boolean => Str.startsWith(SCHEME)(url);

/**
 * Reads the package and skill a link points to, if the link is well formed.
 * @internal
 */
export const parseSkillUrl = (url: string): Option.Option<SkillReference> =>
  pipe(
    url,
    Str.match(REFERENCE),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) =>
      Option.all({ package: Rec.get(groups, "package"), skill: Rec.get(groups, "skill") }),
    ),
  );

/**
 * Text that identifies a referenced skill, for looking it up among the known skills.
 * @internal
 */
export const keyOf = (reference: SkillReference): string =>
  `${reference.package}#${reference.skill}`;

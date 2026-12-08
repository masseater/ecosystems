import { Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 mdlct.reference.scheme Prefix that marks a link as pointing to an agent skill instead of a web page or file. */
const SCHEME = "skill:";

/** @hime5 mdlct.reference.pattern Shape of a link to an agent skill: an npm package name, a hash and a kebab-case skill name. */
const REFERENCE =
  /^skill:(?<package>(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*)#(?<skill>[a-z0-9]+(?:-[a-z0-9]+)*)$/u;

/** @internal */
export interface SkillReference {
  readonly package: string;
  readonly skill: string;
}

/** @internal */
export const isSkillUrl = (url: string): boolean => Str.startsWith(SCHEME)(url);

/** @internal */
export const parseSkillUrl = (url: string): Option.Option<SkillReference> =>
  pipe(
    url,
    Str.match(REFERENCE),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) =>
      Option.all({ package: Rec.get(groups, "package"), skill: Rec.get(groups, "skill") }),
    ),
  );

/** @internal */
export const keyOf = (reference: SkillReference): string =>
  `${reference.package}#${reference.skill}`;

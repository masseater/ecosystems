import { Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 mdlct.reference.scheme */
const SCHEME = "skill:";

/** @hime5 mdlct.reference.pattern */
const REFERENCE =
  /^skill:(?<package>(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*)#(?<skill>[a-z0-9]+(?:-[a-z0-9]+)*)$/u;

/**
 * @hime5 mdlct.reference.skill-reference
 * @internal
 */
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

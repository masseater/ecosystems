import { Array as Arr, Option, Record as Rec, Result, Schema, String as Str, pipe } from "effect";
import { stringify } from "yaml";

import {
  bodyTextOf,
  directoryOf,
  joinPath,
  linksOf,
  parseSkillUrl,
  prerequisitesOf,
  readSkillDocument,
} from "#/skill/index.ts";
import type { SkillDocument } from "#/skill/index.ts";

/** @hime5 mdlct.intent-skill.frontmatter-fence Delimiter line that opens and closes YAML frontmatter in a skill file. */
const FENCE = "---";

/** @hime5 mdlct.intent-skill.line-break Newline joining the frontmatter fences and the skill body into the rewritten text. */
const LINE_BREAK = "\n";

/** @hime5 mdlct.intent-skill.path-separator Forward slash splitting and joining package-relative paths of skills and their links. */
const SEPARATOR = "/";

/** @hime5 mdlct.intent-skill.parent-prefix Relative path prefix that points above the package, used to drop links leaving it. */
const PARENT = "..";

/** @hime5 mdlct.intent-skill.skills-directory Directory of a package that holds its skills, used to keep links to other skills out of sources. */
const SKILLS = "skills";

/** @hime5 mdlct.intent-skill.skill-file Entry file name of a skill, used to recognize links that point at another skill. */
const SKILL_FILE = "SKILL.md";

/** @hime5 mdlct.intent-skill.url-scheme Pattern for a URL scheme, so absolute links such as https are not treated as package sources. */
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;

/** @hime5 mdlct.intent-skill.link-suffix Pattern for a query or fragment trailing a link, stripped before resolving the target file. */
const SUFFIX = /[?#].*$/u;

/** @hime5 mdlct.intent-skill.top-level-segments Path depth of a top-level skill file; deeper files are sub-skills. */
const TOP_LEVEL_SEGMENTS = 3;

/** @hime5 mdlct.intent-skill.core-type Intent skill type given to a top-level skill of a package. */
const CORE = "core";

/** @hime5 mdlct.intent-skill.spec-keys Frontmatter keys defined by the Agent Skills specification, kept at the top level while other keys move into metadata. */
const SPEC_KEYS = new Set(["name", "description", "license", "compatibility", "allowed-tools"]);

/** @hime5 mdlct.intent-skill.sub-skill-type Intent skill type given to a skill nested below a top-level one. */
const SUB_SKILL = "sub-skill";

/** @internal */
export interface IntentInput {
  readonly text: string;
  readonly file: string;
  readonly library: string;
  readonly version: string;
}

const typeOf = (file: string): string =>
  Arr.match(Arr.drop(Str.split(SEPARATOR)(file), TOP_LEVEL_SEGMENTS), {
    onEmpty: () => CORE,
    onNonEmpty: () => SUB_SKILL,
  });

const requiresOf = (document: SkillDocument, library: string): readonly string[] =>
  pipe(
    prerequisitesOf(document),
    Option.map((section) => section.urls),
    Option.getOrElse((): readonly string[] => []),
    Arr.flatMap((url) => Option.toArray(parseSkillUrl(url))),
    Arr.filter((reference) => reference.package === library),
    Arr.map((reference) => reference.skill),
    Arr.dedupe,
  );

const isOwnMaterial = (skillDirectory: string, target: string): boolean =>
  Str.startsWith(`${skillDirectory}${SEPARATOR}`)(target);

const isInPackage = (target: string): boolean =>
  Str.isNonEmpty(target) && !Str.startsWith(PARENT)(target) && !Str.startsWith(SEPARATOR)(target);

const isSkillsTree = (target: string): boolean =>
  Str.startsWith(`${SKILLS}${SEPARATOR}`)(target) && Str.endsWith(SKILL_FILE)(target);

const sourcesOf = (document: SkillDocument, file: string): readonly string[] => {
  const skillDirectory = directoryOf(file);
  return pipe(
    linksOf(document),
    Arr.map((target) => Str.replace(SUFFIX, "")(target.url)),
    Arr.filter(
      (url) => Str.isNonEmpty(url) && !SCHEME.test(url) && !Str.startsWith(SEPARATOR)(url),
    ),
    Arr.map((url) => joinPath(skillDirectory, url)),
    Arr.filter(
      (target) =>
        isInPackage(target) && !isOwnMaterial(skillDirectory, target) && !isSkillsTree(target),
    ),
    Arr.dedupe,
  );
};

const listed = (key: string, values: readonly string[]): Record<string, readonly string[]> =>
  Arr.match(values, {
    onEmpty: () => ({}),
    onNonEmpty: (present) => ({ [key]: present }),
  });

const decodeFields = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));

const frontmatterOf = (document: SkillDocument): Readonly<Record<string, unknown>> =>
  pipe(
    document.frontmatter,
    Option.flatMap(Result.getSuccess),
    Option.flatMap(decodeFields),
    Option.getOrElse((): Readonly<Record<string, unknown>> => ({})),
  );

/** @internal */
export const intentSkillText = ({ text, file, library, version }: IntentInput): string => {
  const document = readSkillDocument(text);
  const fields = frontmatterOf(document);
  const specFields = pipe(
    fields,
    Rec.filter((_value, key) => SPEC_KEYS.has(key)),
  );
  const clientFields = pipe(
    fields,
    Rec.filter((_value, key) => !SPEC_KEYS.has(key)),
    Rec.map(String),
  );
  const frontmatter = {
    ...specFields,
    metadata: { ...clientFields, type: typeOf(file), library, library_version: version },
    ...listed("requires", requiresOf(document, library)),
    ...listed("sources", sourcesOf(document, file)),
  };
  return Arr.join([FENCE, `${stringify(frontmatter)}${FENCE}`, bodyTextOf(text)], LINE_BREAK);
};

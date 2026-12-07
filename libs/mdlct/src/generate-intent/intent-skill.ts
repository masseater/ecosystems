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

/**
 * Delimiter line that opens and closes YAML frontmatter in a skill file.
 * @hime5 mdlct.intent-skill.frontmatter-fence
 */
const FENCE = "---";

/**
 * Newline joining the frontmatter fences and the skill body into the rewritten text.
 * @hime5 mdlct.intent-skill.line-break
 */
const LINE_BREAK = "\n";

/**
 * Forward slash splitting and joining package-relative paths of skills and their links.
 * @hime5 mdlct.intent-skill.path-separator
 */
const SEPARATOR = "/";

/**
 * Relative path prefix that points above the package, used to drop links leaving it.
 * @hime5 mdlct.intent-skill.parent-prefix
 */
const PARENT = "..";

/**
 * Directory of a package that holds its skills, used to keep links to other skills out of sources.
 * @hime5 mdlct.intent-skill.skills-directory
 */
const SKILLS = "skills";

/**
 * Entry file name of a skill, used to recognize links that point at another skill.
 * @hime5 mdlct.intent-skill.skill-file
 */
const SKILL_FILE = "SKILL.md";

/**
 * Pattern for a URL scheme, so absolute links such as https are not treated as package sources.
 * @hime5 mdlct.intent-skill.url-scheme
 */
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;

/**
 * Pattern for a query or fragment trailing a link, stripped before resolving the target file.
 * @hime5 mdlct.intent-skill.link-suffix
 */
const SUFFIX = /[?#].*$/u;

/**
 * Path depth of a top-level skill file; deeper files are sub-skills.
 * @hime5 mdlct.intent-skill.top-level-segments
 */
const TOP_LEVEL_SEGMENTS = 3;

/**
 * Intent skill type given to a top-level skill of a package.
 * @hime5 mdlct.intent-skill.core-type
 */
const CORE = "core";

/**
 * Frontmatter keys defined by the Agent Skills specification, kept at the top level while other
 * keys move into metadata.
 * @hime5 mdlct.intent-skill.spec-keys
 */
const SPEC_KEYS = new Set(["name", "description", "license", "compatibility", "allowed-tools"]);

/**
 * Intent skill type given to a skill nested below a top-level one.
 * @hime5 mdlct.intent-skill.sub-skill-type
 */
const SUB_SKILL = "sub-skill";

/**
 * What rewriting one skill needs: its current text, its package-relative path and the library name
 * and version to record.
 * @internal
 */
export interface IntentInput {
  readonly text: string;
  readonly file: string;
  readonly library: string;
  readonly version: string;
}

/** Classifies a skill as core or sub-skill from how deep its file sits. */
const typeOf = (file: string): string =>
  Arr.match(Arr.drop(Str.split(SEPARATOR)(file), TOP_LEVEL_SEGMENTS), {
    onEmpty: () => CORE,
    onNonEmpty: () => SUB_SKILL,
  });

/**
 * Lists the skills of the same library that a skill names as prerequisites, for the Intent requires
 * field.
 */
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

/**
 * Tells whether a link target lies inside the skill's own directory, which ships with it anyway.
 */
const isOwnMaterial = (skillDirectory: string, target: string): boolean =>
  Str.startsWith(`${skillDirectory}${SEPARATOR}`)(target);

/**
 * Tells whether a resolved link stays inside the package rather than escaping or being absolute.
 */
const isInPackage = (target: string): boolean =>
  Str.isNonEmpty(target) && !Str.startsWith(PARENT)(target) && !Str.startsWith(SEPARATOR)(target);

/**
 * Tells whether a link target is another skill entry file, which belongs in requires rather than
 * sources.
 */
const isSkillsTree = (target: string): boolean =>
  Str.startsWith(`${SKILLS}${SEPARATOR}`)(target) && Str.endsWith(SKILL_FILE)(target);

/**
 * Collects package files a skill links to outside its own directory, for the Intent sources field.
 */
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

/** Adds a frontmatter field only when it has values, so empty lists are left out. */
const listed = (key: string, values: readonly string[]): Record<string, readonly string[]> =>
  Arr.match(values, {
    onEmpty: () => ({}),
    onNonEmpty: (present) => ({ [key]: present }),
  });

/** Reads parsed frontmatter as a string-keyed record, failing softly on anything else. */
const decodeFields = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));

/** Gets a skill's existing frontmatter fields, or none when it is missing or malformed. */
const frontmatterOf = (document: SkillDocument): Readonly<Record<string, unknown>> =>
  pipe(
    document.frontmatter,
    Option.flatMap(Result.getSuccess),
    Option.flatMap(decodeFields),
    Option.getOrElse((): Readonly<Record<string, unknown>> => ({})),
  );

/**
 * Rewrites a skill's text with TanStack Intent frontmatter: spec fields, metadata with type and
 * library version, requires and sources.
 * @internal
 */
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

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

/** @hime5 mdlct.intent-skill.frontmatter-fence */
const FENCE = "---";

/** @hime5 mdlct.intent-skill.line-break */
const LINE_BREAK = "\n";

/** @hime5 mdlct.intent-skill.path-separator */
const SEPARATOR = "/";

/** @hime5 mdlct.intent-skill.parent-prefix */
const PARENT = "..";

/** @hime5 mdlct.intent-skill.skills-directory */
const SKILLS = "skills";

/** @hime5 mdlct.intent-skill.skill-file */
const SKILL_FILE = "SKILL.md";

const stripSuffix = (url: string): string =>
  pipe(
    Str.split(url, "#"),
    Arr.head,
    Option.getOrElse(() => ""),
    (withoutHash) =>
      pipe(
        Str.split(withoutHash, "?"),
        Arr.head,
        Option.getOrElse(() => ""),
      ),
  );

/** @hime5 mdlct.intent-skill.top-level-segments */
const TOP_LEVEL_SEGMENTS = 3;

/** @hime5 mdlct.intent-skill.core-type */
const CORE = "core";

/** @hime5 mdlct.intent-skill.spec-keys */
const SPEC_KEYS = new Set(["name", "description", "license", "compatibility", "allowed-tools"]);

/** @hime5 mdlct.intent-skill.sub-skill-type */
const SUB_SKILL = "sub-skill";

/**
 * @hime5 mdlct.intent-skill.intent-input
 * @internal
 */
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
    Arr.map((target) => stripSuffix(target.url)),
    Arr.filter(
      (url) => Str.isNonEmpty(url) && !URL.canParse(url) && !Str.startsWith(SEPARATOR)(url),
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

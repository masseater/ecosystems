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
} from "#/entities/skill/index.ts";
import type { SkillDocument } from "#/entities/skill/index.ts";

const FENCE = "---";
const LINE_BREAK = "\n";
const SEPARATOR = "/";
const PARENT = "..";
const SKILLS = "skills";
const SKILL_FILE = "SKILL.md";
const SCHEME = /^[a-z][a-z0-9+.-]*:/iu;
const SUFFIX = /[?#].*$/u;
const TOP_LEVEL_SEGMENTS = 3;
const CORE = "core";
const SPEC_KEYS = new Set(["name", "description", "license", "compatibility", "allowed-tools"]);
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

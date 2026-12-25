import { SKILL_FILE } from "@r_masseater/glossary";
import {
  baseName,
  isInside,
  isWithin,
  parent,
  reasonOf,
  segments,
  toJson,
  withoutLeadingNewline,
} from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Option,
  Predicate,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { Root } from "mdast";
import { parse, stringify } from "yaml";

import {
  frontmatterIn,
  linkedFile,
  linksOf,
  parseSkillUrl,
  prerequisiteUrlsOf,
  readMarkdown,
  spanOf,
} from "#/skill/index.ts";

/** @hime5 mdlct.intent-skill.frontmatter-fence */
const FENCE = "---";

/** @hime5 mdlct.intent-skill.line-break */
const LINE_BREAK = "\n";

/** @hime5 mdlct.intent-skill.skills-directory */
const SKILLS = "skills";

/** @hime5 mdlct.intent-skill.top-level-segments */
const TOP_LEVEL_SEGMENTS = 3;

/** @hime5 mdlct.intent-skill.core-type */
const CORE = "core";

/** @hime5 mdlct.intent-skill.sub-skill-type */
const SUB_SKILL = "sub-skill";

/** @hime5 mdlct.intent-skill.spec-keys */
const SPEC_KEYS = new Set(["name", "description", "license", "compatibility", "allowed-tools"]);

/** @hime5 mdlct.intent-skill.generated-keys */
const GENERATED_KEYS = new Set(["requires", "sources"]);

/** @hime5 mdlct.intent-skill.fields-schema */
const Fields = Schema.Record(Schema.String, Schema.Unknown);

/** @hime5 mdlct.intent-skill.frontmatter-schema */
const Frontmatter = Schema.StructWithRest(Schema.Struct({ metadata: Schema.optionalKey(Fields) }), [
  Fields,
]);

const decodeFrontmatter = Schema.decodeUnknownResult(Frontmatter);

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

const frontmatterOf = (tree: Root): Result.Result<typeof Frontmatter.Type, string> =>
  pipe(
    frontmatterIn(tree),
    Result.fromOption(() => "no frontmatter"),
    Result.flatMap(({ value }) =>
      Result.try({ try: (): unknown => parse(value), catch: reasonOf }),
    ),
    Result.flatMap((fields) => Result.mapError(decodeFrontmatter(fields), reasonOf)),
  );

const bodyOf = (tree: Root, text: string): string =>
  pipe(
    frontmatterIn(tree),
    Option.map((yaml) => Str.slice(spanOf(yaml).end.offset)(text)),
    Option.map(withoutLeadingNewline),
    Option.getOrElse(() => text),
  );

const typeOf = (file: string): string => {
  if (segments(file).length > TOP_LEVEL_SEGMENTS) {
    return SUB_SKILL;
  }
  return CORE;
};

const requiresOf = (tree: Root, library: string): readonly string[] =>
  pipe(
    prerequisiteUrlsOf(tree),
    Arr.flatMap((url) => Option.toArray(parseSkillUrl(url))),
    Arr.filter((reference) => reference.package === library),
    Arr.map((reference) => reference.skill),
    Arr.dedupe,
  );

const isSkillFile = (target: string): boolean =>
  isInside(SKILLS)(target) && baseName(target) === SKILL_FILE;

const sourcesOf = (tree: Root, file: string): readonly string[] => {
  const isOwnMaterial = isWithin(parent(file));
  return pipe(
    linksOf(tree),
    Arr.flatMap(({ url }) => Option.toArray(linkedFile(file)(url))),
    Arr.filter(
      (target) => Str.isNonEmpty(target) && !isOwnMaterial(target) && !isSkillFile(target),
    ),
    Arr.dedupe,
  );
};

const listed = (key: string, values: readonly string[]): Record<string, readonly string[]> =>
  Arr.match(values, {
    onEmpty: () => ({}),
    onNonEmpty: (present) => ({ [key]: present }),
  });

const textOf = (value: unknown): string => {
  if (Predicate.isObjectOrArray(value)) {
    return toJson(value);
  }
  return String(value);
};

/** @internal */
export const intentSkillText = ({
  text,
  file,
  library,
  version,
}: IntentInput): Result.Result<string, string> => {
  const written = Str.replaceAll("\r\n", LINE_BREAK)(text);
  const tree = readMarkdown(written);
  return pipe(
    frontmatterOf(tree),
    Result.map(({ metadata = {}, ...fields }) => {
      const specFields = pipe(
        fields,
        Rec.filter((_value, key) => SPEC_KEYS.has(key)),
      );
      const clientFields = pipe(
        fields,
        Rec.filter((_value, key) => !SPEC_KEYS.has(key) && !GENERATED_KEYS.has(key)),
      );
      const frontmatter = {
        ...specFields,
        metadata: {
          ...pipe({ ...metadata, ...clientFields }, Rec.map(textOf)),
          type: typeOf(file),
          library,
          library_version: version,
        },
        ...listed("requires", requiresOf(tree, library)),
        ...listed("sources", sourcesOf(tree, file)),
      };
      return Arr.join(
        [FENCE, `${stringify(frontmatter)}${FENCE}`, bodyOf(tree, written)],
        LINE_BREAK,
      );
    }),
  );
};

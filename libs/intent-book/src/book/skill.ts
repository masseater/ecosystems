import { Array as Arr, Effect, Option, pipe, Schema, String as Str } from "effect";
import { parse } from "yaml";

/** @hime5 intent-book.skill.reference */
export interface Reference {
  readonly file: string;
  readonly text: string;
}

/** @hime5 intent-book.skill.skill */
export interface Skill {
  readonly name: string;
  readonly description: string;
  readonly type: Option.Option<string>;
  readonly framework: Option.Option<string>;
  readonly libraryVersion: Option.Option<string>;
  readonly requires: readonly string[];
  readonly sources: readonly string[];
  readonly text: string;
  readonly body: string;
  readonly references: readonly Reference[];
}

const taggedError = Schema.TaggedError;

export class SkillFormatError extends taggedError<
  SkillFormatError,
  { readonly brand: unique symbol }
>()("SkillFormatError", { skill: Schema.String, reason: Schema.String }) {}

/** @hime5 intent-book.skill.scalar-schema */
const Scalar = Schema.Union([Schema.String, Schema.Finite]);

/** @hime5 intent-book.skill.optional-text-schema */
const OptionalText = Schema.String.pipe(Schema.optionalKey);

/** @hime5 intent-book.skill.optional-scalar-schema */
const OptionalScalar = Scalar.pipe(Schema.optionalKey);

/** @hime5 intent-book.skill.optional-list-schema */
const OptionalList = Schema.Array(Schema.String).pipe(Schema.optionalKey);

/** @hime5 intent-book.skill.metadata-schema */
const Metadata = Schema.Struct({
  type: OptionalText,
  framework: OptionalText,
  library_version: OptionalScalar,
});

/** @hime5 intent-book.skill.frontmatter-schema */
const Frontmatter = Schema.Struct({
  description: Schema.String,
  type: OptionalText,
  framework: OptionalText,
  library_version: OptionalScalar,
  metadata: Metadata.pipe(Schema.optionalKey),
  requires: OptionalList,
  sources: OptionalList,
});

type FrontmatterData = typeof Frontmatter.Type;

/** @hime5 intent-book.skill.frontmatter-pattern */
const DELIMITER = "---";

/** @hime5 intent-book.skill.delimiter-line-count */
const ONE = 1;

/** @hime5 intent-book.skill.whitespace */
const WHITESPACE = /\s+/gu;

/** @hime5 intent-book.skill.no-entries */
const NO_ENTRIES: readonly string[] = [];

const decodeFrontmatter = Schema.decodeUnknownEffect(Frontmatter);

const isDelimiterLine = (line: string): boolean => Str.trimEnd(line) === DELIMITER;

const splitFrontmatter = (
  text: string,
): Option.Option<{ readonly yaml: string; readonly body: string }> => {
  const lines = Str.split(Str.replaceAll("\r\n", "\n")(text), "\n");
  if (!Option.exists(Arr.head(lines), isDelimiterLine)) {
    return Option.none();
  }
  const rest = Arr.drop(lines, ONE);
  return pipe(
    Arr.findFirstIndex(rest, isDelimiterLine),
    Option.map((index) => ({
      yaml: Arr.join(Arr.take(rest, index), "\n"),
      body: Arr.join(Arr.drop(rest, index + ONE), "\n"),
    })),
  );
};

const failed = (skill: string, reason: string): SkillFormatError =>
  SkillFormatError.make({ skill, reason });

const textOfScalar = (value: Option.Option<string | number>): Option.Option<string> =>
  value.pipe(Option.map((scalar) => globalThis.String(scalar)));

const metadataOr = <Value>(
  frontmatter: FrontmatterData,
  read: (
    source: Readonly<Pick<FrontmatterData, "type" | "framework" | "library_version">>,
  ) => Value | undefined,
): Option.Option<Value> =>
  Option.fromNullishOr(frontmatter.metadata).pipe(
    Option.flatMapNullishOr(read),
    Option.orElse(() => Option.fromNullishOr(read(frontmatter))),
  );

export const parseSkill = Effect.fn("parseSkill")(function* parseSkill(
  input: Readonly<{
    name: string;
    text: string;
    references: readonly { readonly file: string; readonly text: string }[];
  }>,
) {
  const parts = yield* splitFrontmatter(input.text).pipe(
    Effect.fromOption,
    Effect.mapError(() => failed(input.name, "SKILL.md has no frontmatter")),
  );
  const data: unknown = yield* Effect.try({
    try: (): unknown => parse(parts.yaml),
    catch: (cause) => failed(input.name, `frontmatter is not YAML: ${globalThis.String(cause)}`),
  });
  const frontmatter = yield* decodeFrontmatter(data).pipe(
    Effect.mapError((error) => failed(input.name, error.message)),
  );
  const skill: Skill = {
    name: input.name,
    description: pipe(frontmatter.description, Str.replaceAll(WHITESPACE, " "), Str.trim),
    type: metadataOr(frontmatter, (source) => source.type),
    framework: metadataOr(frontmatter, (source) => source.framework),
    libraryVersion: textOfScalar(metadataOr(frontmatter, (source) => source.library_version)),
    requires: frontmatter.requires ?? NO_ENTRIES,
    sources: frontmatter.sources ?? NO_ENTRIES,
    text: input.text,
    body: parts.body,
    references: input.references,
  };
  return skill;
});

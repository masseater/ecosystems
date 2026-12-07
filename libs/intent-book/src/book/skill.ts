import { Effect, Option, pipe, Record, Schema, String as Str } from "effect";
import { parse } from "yaml";

/** A reference file shipped beside a SKILL.md, with its path and text. */
export interface Reference {
  readonly file: string;
  readonly text: string;
}

/**
 * An agent skill read from its SKILL.md, with the frontmatter fields the site shows, its body and
 * its reference files.
 */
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

/** Alias of the tagged error constructor so the error class below can extend it. */
const taggedError = Schema.TaggedError;

export class SkillFormatError extends taggedError<
  SkillFormatError,
  { readonly brand: unique symbol }
>()("SkillFormatError", { skill: Schema.String, reason: Schema.String }) {}

/** Frontmatter value that may be written as text or as a number, such as a library version. */
const Scalar = Schema.Union([Schema.String, Schema.Finite]);

/** Frontmatter field that may be left out and otherwise holds text. */
const OptionalText = Schema.String.pipe(Schema.optionalKey);

/** Frontmatter field that may be left out and otherwise holds text or a number. */
const OptionalScalar = Scalar.pipe(Schema.optionalKey);

/** Frontmatter field that may be left out and otherwise holds a list of strings. */
const OptionalList = Schema.Array(Schema.String).pipe(Schema.optionalKey);

/** Nested metadata block where newer skills put their type, framework and library version. */
const Metadata = Schema.Struct({
  type: OptionalText,
  framework: OptionalText,
  library_version: OptionalScalar,
});

/** YAML header of a SKILL.md as the site reads it. */
const Frontmatter = Schema.Struct({
  description: Schema.String,
  type: OptionalText,
  framework: OptionalText,
  library_version: OptionalScalar,
  metadata: Metadata.pipe(Schema.optionalKey),
  requires: OptionalList,
  sources: OptionalList,
});

/** Decoded YAML header of a SKILL.md. */
type FrontmatterData = typeof Frontmatter.Type;

/**
 * Matches a SKILL.md and captures its YAML header and the Markdown body after it.
 * @hime5 intent-book.skill.frontmatter-pattern
 */
const FRONTMATTER = /^---[ \t]*\r?\n(?<yaml>[\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)(?<body>[\s\S]*)$/u;

/**
 * Matches runs of whitespace collapsed into one space in a skill description.
 * @hime5 intent-book.skill.whitespace
 */
const WHITESPACE = /\s+/gu;

/**
 * Empty requires or sources list for a skill that declares none.
 * @hime5 intent-book.skill.no-entries
 */
const NO_ENTRIES: readonly string[] = [];

/** Validates parsed YAML against the expected SKILL.md header. */
const decodeFrontmatter = Schema.decodeUnknownEffect(Frontmatter);

/** Separates a SKILL.md into its YAML header and Markdown body, if it has a header. */
const splitFrontmatter = (
  text: string,
): Option.Option<{ readonly yaml: string; readonly body: string }> =>
  Str.match(FRONTMATTER)(text).pipe(
    Option.flatMap((found) => Option.fromNullishOr(found.groups)),
    Option.flatMap((groups) =>
      Option.all({ yaml: Record.get(groups, "yaml"), body: Record.get(groups, "body") }),
    ),
  );

/** Reports why a skill's SKILL.md cannot be read. */
const failed = (skill: string, reason: string): SkillFormatError =>
  SkillFormatError.make({ skill, reason });

/** Turns a version written as a number into text. */
const textOfScalar = (value: Option.Option<string | number>): Option.Option<string> =>
  value.pipe(Option.map((scalar) => globalThis.String(scalar)));

/** Reads a field from the nested metadata block, falling back to the top level of the header. */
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

/**
 * Reads a SKILL.md and its reference files into a skill, failing when the header is missing or
 * malformed.
 */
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

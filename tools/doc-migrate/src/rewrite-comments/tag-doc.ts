import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 doc-migrate.rewrite-doc-margin The JSDoc delimiters and the asterisks that open its lines, stripped to get the text. */
const DOC_MARGIN = /^\/\*\*|\*\/$|^\s*\*(?!\/) ?/gmu;

/** @hime5 doc-migrate.rewrite-tag-line A line of a JSDoc block that starts a tag, split into the tag name and its text. */
const TAG_LINE = /^@(?<name>[\w-]+)\s*(?<text>.*)$/u;

/** @hime5 doc-migrate.bare-at A word that starts with an at sign outside backticks, which the JSDoc parser would read as a new tag. */
const BARE_AT = /(?<=^|\s)(?<word>@\S+)/gu;

/** @hime5 doc-migrate.kept-tags The tags a JSDoc keeps besides the concept tag: internal keeps a test-only export alive in fallow, and stability lets an export of the Effect language service's stability check expose an unstable API. */
const KEPT_TAGS = ["internal", "stability"];

interface Tag {
  readonly name: string;
  readonly text: string;
}

interface ReadDoc {
  readonly prose: string;
  readonly tags: readonly Tag[];
}

const oneLine = (lines: readonly string[]): string =>
  pipe(lines, Arr.join(" "), Str.replaceAll(/\s+/gu, " "), Str.trim);

const tagOf = (line: string): Option.Option<Tag> =>
  pipe(
    Option.fromNullishOr(TAG_LINE.exec(line)),
    Option.flatMapNullishOr(({ groups }) => groups),
    Option.map((groups) => ({
      name: Option.getOrElse(Rec.get(groups, "name"), () => ""),
      text: Option.getOrElse(Rec.get(groups, "text"), () => ""),
    })),
  );

const continued = (found: readonly Tag[], line: string): readonly Tag[] =>
  Arr.match(found, {
    onEmpty: () => found,
    onNonEmpty: Arr.modifyLastNonEmpty((last) => ({ ...last, text: `${last.text} ${line}` })),
  });

const tagsOf = (lines: readonly string[]): readonly Tag[] =>
  Arr.reduce(lines, Arr.empty<Tag>() as readonly Tag[], (found, line) =>
    Option.match(tagOf(line), {
      onNone: () => continued(found, line),
      onSome: (tag) => [...found, tag],
    }),
  );

const tagStartOf = (tag: string): RegExp =>
  new RegExp(String.raw`\s+(?=@(?:${Arr.join([tag, ...KEPT_TAGS], "|")})(?:\s|$))`, "u");

const readDoc = (text: string, tag: string): ReadDoc => {
  const tagStart = tagStartOf(tag);
  const lines = pipe(
    text,
    Str.replaceAll(DOC_MARGIN, ""),
    Str.split("\n"),
    Arr.flatMap((line) => Str.split(line, tagStart)),
    Arr.map(Str.trim),
  );
  const [proseLines, tagLines] = pipe(
    lines,
    Arr.findFirstIndex((line) => Option.isSome(tagOf(line))),
    Option.match({
      onNone: () => [lines, []] as const,
      onSome: (index) => Arr.splitAt(lines, index),
    }),
  );
  return { prose: oneLine(proseLines), tags: tagsOf(tagLines) };
};

const quotedAts = (text: string): string =>
  Option.match(Option.liftPredicate(text, Str.includes("`")), {
    onNone: () => Str.replaceAll(BARE_AT, "`$<word>`")(text),
    onSome: () => text,
  });

const tagText = ({ name, text }: Tag): string => oneLine([`@${name}`, text]);

const conceptText =
  (tag: string, prose: string) =>
  (concept: Tag): string => {
    const [id, ...rest] = Str.split(Str.trim(concept.text), " ");
    const written = Arr.match(rest, { onEmpty: () => prose, onNonEmpty: Arr.join(" ") });
    return oneLine([`@${tag}`, id, quotedAts(written)]);
  };

/** @internal */
export const rewrittenDoc =
  (tag: string) =>
  (text: string): Option.Option<string> => {
    const { prose, tags } = readDoc(text, tag);
    const kept = pipe(
      tags,
      Arr.filter(({ name }) => pipe(KEPT_TAGS, Arr.contains(name))),
      Arr.map(tagText),
    );
    const concept = pipe(
      tags,
      Arr.findFirst(({ name }) => name === tag),
      Option.map(conceptText(tag, prose)),
      Option.toArray,
    );
    return Arr.match([...concept, ...kept], {
      onEmpty: () => Option.none(),
      onNonEmpty: (parts) => Option.some(`/** ${Arr.join(parts, " ")} */`),
    });
  };

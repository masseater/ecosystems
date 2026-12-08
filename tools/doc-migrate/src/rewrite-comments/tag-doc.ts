import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 doc-migrate.rewrite-doc-margin */
const DOC_MARGIN = /^\/\*\*|\*\/$|^\s*\*(?!\/) ?/gmu;

/** @hime5 doc-migrate.rewrite-tag-line */
const TAG_LINE = /^@(?<name>[\w-]+)\s*(?<text>.*)$/u;

/** @hime5 doc-migrate.kept-tags */
const KEPT_TAGS = ["internal", "stability"];

/** @hime5 doc-migrate.tag */
interface Tag {
  readonly name: string;
  readonly text: string;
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

const readTags = (text: string, tag: string): readonly Tag[] => {
  const tagStart = tagStartOf(tag);
  const lines = pipe(
    text,
    Str.replaceAll(DOC_MARGIN, ""),
    Str.split("\n"),
    Arr.flatMap((line) => Str.split(line, tagStart)),
    Arr.map(Str.trim),
  );
  return pipe(
    lines,
    Arr.findFirstIndex((line) => Option.isSome(tagOf(line))),
    Option.match({
      onNone: () => [],
      onSome: (index) => tagsOf(Arr.drop(lines, index)),
    }),
  );
};

const tagText = ({ name, text }: Tag): string => oneLine([`@${name}`, text]);

const conceptText =
  (tag: string) =>
  (concept: Tag): string => {
    const [id] = Str.split(Str.trim(concept.text), " ");
    return oneLine([`@${tag}`, id]);
  };

/** @internal */
export const rewrittenDoc =
  (tag: string) =>
  (text: string): Option.Option<string> => {
    const tags = readTags(text, tag);
    const kept = pipe(
      tags,
      Arr.filter(({ name }) => pipe(KEPT_TAGS, Arr.contains(name))),
      Arr.map(tagText),
    );
    const concept = pipe(
      tags,
      Arr.findFirst(({ name }) => name === tag),
      Option.map(conceptText(tag)),
      Option.toArray,
    );
    return Arr.match([...concept, ...kept], {
      onEmpty: () => Option.none(),
      onNonEmpty: (parts) => Option.some(`/** ${Arr.join(parts, " ")} */`),
    });
  };

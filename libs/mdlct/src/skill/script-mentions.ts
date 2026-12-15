import { Array as Arr, Option, Predicate, Result, String as Str, pipe } from "effect";
import type { Nodes, Root } from "mdast";
import { parse as parseShell } from "shell-quote";

import { bodyTextOf, readSkillDocument } from "./skill-document.ts";
import type { SkillDocument } from "./skill-document.ts";

/** @hime5 mdlct.script-mentions.mention-kind */
export type MentionKind = "word" | "link";

/** @hime5 mdlct.script-mentions.script-mention */
export interface ScriptMention {
  readonly kind: MentionKind;
  readonly text: string;
  readonly line: number;
  readonly column: number;
}

/** @hime5 mdlct.script-mentions.skill-directory */
const SKILL_DIRECTORY = `\${CLAUDE_SKILL_DIR}/`;

/** @hime5 mdlct.script-mentions.scripts-directory */
const SCRIPTS = "scripts/";

/** @hime5 mdlct.script-mentions.relative-scripts */
const RELATIVE_SCRIPTS = "./scripts/";

/** @hime5 mdlct.script-mentions.allowed-tools */
const ALLOWED_TOOLS = "allowed-tools";

/** @hime5 mdlct.script-mentions.bash-tool */
const BASH_TOOL = "Bash(";

/** @hime5 mdlct.script-mentions.script-extension */
const SCRIPT_EXTENSION = ".ts";

/** @hime5 mdlct.script-mentions.first */
const FIRST = 1;

/** @hime5 mdlct.script-mentions.start */
const START = 0;

/** @hime5 mdlct.script-mentions.close */
const CLOSE = ")";

/** @hime5 mdlct.script-mentions.line-break */
const LINE_BREAK = "\n";

/** @hime5 mdlct.script-mentions.found-word */
interface FoundWord {
  readonly text: string;
  readonly search: string;
}

/** @hime5 mdlct.script-mentions.spot */
interface Spot {
  readonly text: string;
  readonly offset: number;
  readonly end: number;
}

const variable = (name: string): string => `\${${name}}`;

const opOf = (entry: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(entry, Predicate.isObject),
    Option.flatMap((found) => Option.fromNullishOr((found as { readonly op?: unknown }).op)),
    Option.filter(Predicate.isString),
  );

const wordOf = (entry: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(entry, Predicate.isString),
    Option.orElse(() =>
      pipe(
        Option.liftPredicate(entry, Predicate.isObject),
        Option.filter((found) => opOf(found).pipe(Option.contains("glob"))),
        Option.flatMap((found) =>
          Option.fromNullishOr((found as { readonly pattern?: unknown }).pattern),
        ),
        Option.filter(Predicate.isString),
      ),
    ),
  );

/** @hime5 mdlct.script-mentions.before-close */
const BEFORE_CLOSE = 2;

const openingBefore = (entries: readonly unknown[], close: number): Option.Option<number> =>
  pipe(
    Arr.take(entries, close),
    Arr.findLastIndex((entry) => pipe(opOf(entry), Option.contains("<"))),
  );

const angledPrefix = (entries: readonly unknown[], index: number): Option.Option<string> =>
  pipe(
    Arr.get(entries, index - FIRST),
    Option.flatMap(opOf),
    Option.filter((op) => op === ">"),
    Option.flatMap(() => openingBefore(entries, index - FIRST)),
    Option.flatMap((open) => {
      const inner = pipe(entries, Arr.drop(open + FIRST), Arr.take(index - BEFORE_CLOSE - open));
      const words = pipe(inner, Arr.map(wordOf), Arr.getSomes);
      return Option.liftPredicate(words, (found) => found.length === inner.length);
    }),
    Option.map((words) => `<${Arr.join(words, " ")}>`),
  );

const wordsOf = (command: string): readonly FoundWord[] => {
  const entries = pipe(
    Result.try((): readonly unknown[] => parseShell(command, variable)),
    Result.getOrElse((): readonly unknown[] => []),
  );
  return pipe(
    entries,
    Arr.flatMap((entry, index) =>
      pipe(
        wordOf(entry),
        Option.map((word) => ({
          text: pipe(
            angledPrefix(entries, index),
            Option.filter(() => Str.startsWith(`/${SCRIPTS}`)(word)),
            Option.map((prefix) => `${prefix}${word}`),
            Option.getOrElse(() => word),
          ),
          search: word,
        })),
        Option.toArray,
      ),
    ),
  );
};

const pointsToScript = (word: string): boolean =>
  Str.startsWith(SKILL_DIRECTORY)(word) ||
  Str.startsWith(SCRIPTS)(word) ||
  Str.startsWith(RELATIVE_SCRIPTS)(word) ||
  (Str.startsWith("<")(word) && Str.includes(`>/${SCRIPTS}`)(word));

const isRelativeScript = (url: string): boolean =>
  !Str.includes(":")(url) && Str.endsWith(SCRIPT_EXTENSION)(url);

const positionIn = (
  text: string,
  offset: number,
): { readonly line: number; readonly column: number } => {
  const before = Str.slice(START, offset)(text);
  const lines = Str.split(before, LINE_BREAK);
  return {
    line: lines.length,
    column:
      pipe(
        Arr.last(lines),
        Option.map((last) => last.length),
        Option.getOrElse(() => START),
      ) + FIRST,
  };
};

const mentionsIn =
  (source: string, lineShift: number) =>
  ({ text, offset, end }: Spot): readonly ScriptMention[] => {
    let cursor = offset;
    return pipe(
      wordsOf(text),
      Arr.filter(({ text: word }) => pointsToScript(word)),
      Arr.map(({ text: word, search }) => {
        const at = pipe(
          Str.indexOf(search)(Str.slice(cursor, end)(source)),
          Option.map((index) => index + cursor),
          Option.getOrElse(() => offset),
        );
        cursor = at;
        const position = positionIn(source, at);
        return {
          kind: "word" as const,
          text: word,
          line: position.line + lineShift,
          column: position.column,
        };
      }),
    );
  };

const offsetsOf = (node: Nodes): Option.Option<readonly [number, number]> =>
  pipe(
    Option.fromNullishOr(node.position),
    Option.flatMap(({ start, end }) =>
      Option.zipWith(
        Option.fromNullishOr(start.offset),
        Option.fromNullishOr(end.offset),
        (from, to) => [from, to] as const,
      ),
    ),
  );

/** @hime5 mdlct.script-mentions.found-link */
interface FoundLink {
  readonly url: string;
  readonly offset: number;
}

/** @hime5 mdlct.script-mentions.collected */
interface Collected {
  readonly spots: readonly Spot[];
  readonly links: readonly FoundLink[];
}

/** @hime5 mdlct.script-mentions.nothing */
const NOTHING: Collected = { spots: [], links: [] };

const merged = (parts: readonly Collected[]): Collected => ({
  spots: pipe(
    parts,
    Arr.flatMap(({ spots }) => spots),
  ),
  links: pipe(
    parts,
    Arr.flatMap(({ links }) => links),
  ),
});

const ownParts = (node: Nodes, inLink: boolean): Collected => {
  const offsets = Option.toArray(offsetsOf(node));
  if (node.type === "code" || (node.type === "inlineCode" && !inLink)) {
    return {
      spots: pipe(
        offsets,
        Arr.map(([offset, end]) => ({ text: node.value, offset, end })),
      ),
      links: [],
    };
  }
  if (node.type === "link" && isRelativeScript(node.url)) {
    return {
      spots: [],
      links: pipe(
        offsets,
        Arr.map(([offset]) => ({ url: node.url, offset })),
      ),
    };
  }
  return NOTHING;
};

const collect = (node: Nodes, inLink: boolean): Collected => {
  const own = ownParts(node, inLink);
  if (!("children" in node)) {
    return own;
  }
  const nested = inLink || node.type === "link";
  return merged([
    own,
    ...pipe(
      node.children,
      Arr.map((child: Nodes) => collect(child, nested)),
    ),
  ]);
};

const bodyParts = (tree: Root): Collected => collect(tree, false);

const isList = (value: unknown): value is readonly unknown[] => Arr.isArray(value);

const toolLists = (value: unknown): readonly unknown[] => {
  if (Predicate.isString(value)) {
    return [value];
  }
  return pipe(
    Option.liftPredicate(value, isList),
    Option.getOrElse((): readonly unknown[] => []),
  );
};

const bashCommands = (value: unknown): readonly string[] =>
  pipe(
    toolLists(value),
    Arr.filter(Predicate.isString),
    Arr.flatMap((tools) => Str.split(tools, BASH_TOOL)),
    Arr.drop(FIRST),
    Arr.flatMap((rest) =>
      pipe(
        Str.lastIndexOf(CLOSE)(rest),
        Option.map((close) => Str.slice(START, close)(rest)),
        Option.toArray,
      ),
    ),
  );

const allowedToolsOf = (document: SkillDocument): readonly string[] =>
  pipe(
    document.frontmatter,
    Option.flatMap(Result.getSuccess),
    Option.filter(Predicate.isObject),
    Option.map((frontmatter) =>
      bashCommands((frontmatter as Readonly<Record<string, unknown>>)[ALLOWED_TOOLS]),
    ),
    Option.getOrElse((): readonly string[] => []),
  );

const frontmatterMentions = (text: string, document: SkillDocument): readonly ScriptMention[] => {
  const head = pipe(
    Str.split(text, LINE_BREAK),
    Arr.take(document.bodyOffset),
    Arr.join(LINE_BREAK),
  );
  return pipe(
    allowedToolsOf(document),
    Arr.flatMap((command) =>
      pipe(
        Str.indexOf(command)(head),
        Option.map((offset) =>
          mentionsIn(head, START)({ text: command, offset, end: head.length }),
        ),
        Option.getOrElse((): readonly ScriptMention[] => []),
      ),
    ),
  );
};

export const scriptMentions = (text: string): readonly ScriptMention[] => {
  const document = readSkillDocument(text);
  const body = bodyTextOf(text);
  const { spots, links } = bodyParts(document.tree);
  return [
    ...frontmatterMentions(text, document),
    ...pipe(spots, Arr.flatMap(mentionsIn(body, document.bodyOffset))),
    ...pipe(
      links,
      Arr.map(({ url, offset }): ScriptMention => {
        const position = positionIn(body, offset);
        return {
          kind: "link",
          text: url,
          line: position.line + document.bodyOffset,
          column: position.column,
        };
      }),
    ),
  ];
};

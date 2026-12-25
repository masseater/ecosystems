import { TYPESCRIPT_EXTENSION } from "@r_masseater/glossary";
import { joinAll, startsWithAny } from "@r_masseater/quinvaro";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { allowedCommandWordsIn } from "./allowed-tools.ts";
import { relativePathOf } from "./linked-file.ts";
import { linksOf } from "./links.ts";
import type { FoundLink } from "./links.ts";
import { codeIn, placedSourcesOf } from "./literal-places.ts";
import type { PlacedSource } from "./literal-places.ts";
import { frontmatterIn, readMarkdown, spanOf } from "./markdown.ts";
import { shellWordsIn } from "./shell-words.ts";
import type { ShellWord } from "./shell-words.ts";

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

/** @hime5 mdlct.script-mentions.bare-skill-directory */
const BARE_SKILL_DIRECTORY = "$CLAUDE_SKILL_DIR/";

/** @hime5 mdlct.script-mentions.script-places */
const SCRIPT_PLACES: readonly string[] = [SKILL_DIRECTORY, "scripts/", "./scripts/"];

/** @hime5 mdlct.script-mentions.placeholder-place */
const PLACEHOLDER_PLACE = ">/scripts/";

const spelled = (word: string): string => {
  if (Str.startsWith(BARE_SKILL_DIRECTORY)(word)) {
    return `${SKILL_DIRECTORY}${Str.slice(BARE_SKILL_DIRECTORY.length)(word)}`;
  }
  return word;
};

const pointsToScript = (word: string): boolean =>
  startsWithAny(SCRIPT_PLACES)(word) ||
  (Str.startsWith("<")(word) && Str.includes(PLACEHOLDER_PLACE)(word));

const mentionsBy =
  (wordsIn: (source: string) => readonly ShellWord[]) =>
  ({ source, placeOf }: PlacedSource): readonly ScriptMention[] =>
    pipe(
      wordsIn(source),
      Arr.map(({ value, at }) => ({ text: spelled(value), at })),
      Arr.filter(({ text }) => pointsToScript(text)),
      Arr.map(({ text, at }) => ({ kind: "word", text, ...placeOf(at) })),
    );

const linkMention = ({ node, url }: FoundLink): Option.Option<ScriptMention> =>
  pipe(
    relativePathOf(url),
    Option.map(joinAll),
    Option.filter(Str.endsWith(TYPESCRIPT_EXTENSION)),
    Option.map((text) => {
      const { line, column } = spanOf(node).start;
      return { kind: "link", text, line, column };
    }),
  );

export const scriptMentions = (text: string): readonly ScriptMention[] => {
  const tree = readMarkdown(text);
  const placedSourceOf = placedSourcesOf(text);
  return [
    ...pipe(
      Option.toArray(frontmatterIn(tree)),
      Arr.map(placedSourceOf),
      Arr.flatMap(mentionsBy(allowedCommandWordsIn)),
    ),
    ...pipe(codeIn(tree), Arr.map(placedSourceOf), Arr.flatMap(mentionsBy(shellWordsIn))),
    ...pipe(
      linksOf(tree),
      Arr.flatMap((link) => Option.toArray(linkMention(link))),
    ),
  ];
};

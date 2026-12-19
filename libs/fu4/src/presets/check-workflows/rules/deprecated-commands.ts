import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import { runOf } from "#/presets/check-workflows/step.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { Step } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** @hime5 fu4.check-deprecated-commands.alternatives */
const ALTERNATIVES: Readonly<Record<string, string>> = {
  "set-output": 'echo "{name}={value}" >> $GITHUB_OUTPUT',
  "save-state": 'echo "{name}={value}" >> $GITHUB_STATE',
  "set-env": 'echo "{name}={value}" >> $GITHUB_ENV',
};

/** @hime5 fu4.check-deprecated-commands.path-command */
const PATH_COMMAND = "add-path";

/** @hime5 fu4.check-deprecated-commands.path-alternative */
const PATH_ALTERNATIVE = 'echo "{path}" >> $GITHUB_PATH';

/** @hime5 fu4.check-deprecated-commands.marker */
const MARKER = "::";

/** @hime5 fu4.check-deprecated-commands.name-key */
const NAME_KEY = "name=";

/**
 * @hime5 fu4.check-deprecated-commands.space
 * @hime5-distinct The \s class of Go's RE2 syntax, which actionlint's deprecated-commands pattern uses
 */
const SPACE = new Set(["\t", "\n", "\f", "\r", " "]);

/** @hime5 fu4.check-deprecated-commands.name-punctuation */
const NAME_PUNCTUATION = new Set(["_", "-"]);

/** @hime5 fu4.check-deprecated-commands.next */
const NEXT = 1;

/** @hime5 fu4.check-deprecated-commands.scan */
type Scan = (text: string) => (from: number) => Option.Option<number>;

/** @hime5 fu4.check-deprecated-commands.found */
type Found = readonly [Option.Option<string>, Option.Option<number>];

const runEnd = (text: string, from: number, keep: (char: string) => boolean): number => {
  let end = from;
  while (Option.exists(Str.charAt(end)(text), keep)) {
    end += NEXT;
  }
  return end;
};

const many =
  (keep: (char: string) => boolean): Scan =>
  (text) =>
  (from) =>
    Option.some(runEnd(text, from, keep));

const some =
  (keep: (char: string) => boolean): Scan =>
  (text) =>
  (from) =>
    Option.filter(many(keep)(text)(from), (end) => end > from);

const one =
  (keep: (char: string) => boolean): Scan =>
  (text) =>
  (from) =>
    pipe(
      Str.charAt(from)(text),
      Option.filter(keep),
      Option.map(() => from + NEXT),
    );

const literal =
  (word: string): Scan =>
  (text) =>
  (from) =>
    pipe(
      Option.some(from + word.length),
      Option.filter(() => Str.startsWith(word, from)(text)),
    );

const sequence =
  (scans: readonly Scan[]): Scan =>
  (text) =>
  (from) =>
    Arr.reduce(scans, Option.some(from), (at, scan) => pipe(at, Option.flatMap(scan(text))));

const isSpace = (char: string): boolean => SPACE.has(char);

const isLetter = (char: string): boolean =>
  (char >= "a" && char <= "z") || (char >= "A" && char <= "Z");

const isNameChar = (char: string): boolean => isLetter(char) || NAME_PUNCTUATION.has(char);

const isValueChar = (char: string): boolean => !isSpace(char);

const named = (command: string): Scan =>
  sequence([
    literal(MARKER),
    literal(command),
    some(isSpace),
    literal(NAME_KEY),
    one(isLetter),
    many(isNameChar),
    literal(MARKER),
    some(isValueChar),
  ]);

const commands = (): readonly (readonly [string, Scan])[] => [
  ...Arr.map(Rec.keys(ALTERNATIVES), (command): readonly [string, Scan] => [
    command,
    named(command),
  ]),
  [
    PATH_COMMAND,
    sequence([literal(MARKER), literal(PATH_COMMAND), literal(MARKER), some(isValueChar)]),
  ],
];

const commandAt =
  (text: string) =>
  (from: number): Option.Option<readonly [string, number]> =>
    Arr.findFirst(commands(), ([command, scan]) =>
      Option.map(scan(text)(from), (end): readonly [string, number] => [command, end]),
    );

const foundAt =
  (text: string) =>
  (from: number): Found =>
    Option.match(commandAt(text)(from), {
      onNone: (): Found => [Option.none(), Str.indexOf(MARKER, from + NEXT)(text)],
      onSome: ([command, end]): Found => [Option.some(command), Str.indexOf(MARKER, end)(text)],
    });

export const deprecatedIn = (text: string): readonly string[] => {
  const found = foundAt(text);
  return Arr.getSomes(Arr.unfold(Str.indexOf(MARKER)(text), Option.map(found)));
};

export const scriptOf = (step: Step): readonly Text[] =>
  pipe(
    runOf(step),
    Option.flatMap((run) => Option.fromNullishOr(run.run)),
    Option.toArray,
  );

/** @hime5 fu4.check-deprecated-commands.rule */
export const deprecatedCommands = workflowRule({
  description: "Reports workflow commands GitHub removed, such as set-output",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-deprecated-workflow-commands",
  visitor: (fail): Visitor => ({
    ...NOOP,
    step: (step): void => {
      for (const script of scriptOf(step)) {
        for (const command of deprecatedIn(script.value)) {
          const alternative = Option.getOrElse(
            Rec.get(ALTERNATIVES, command),
            () => PATH_ALTERNATIVE,
          );
          fail(
            script,
            `workflow command ${quote(command)} was deprecated. use \`${alternative}\` instead: https://docs.github.com/en/actions/using-workflows/workflow-commands-for-github-actions`,
          );
        }
      }
    },
  }),
});

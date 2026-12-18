import { extensionOf } from "@r_masseater/quinvaro";
import type { TxtParagraphNode } from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, Predicate, String as Str, pipe } from "effect";

import { getTokenizer } from "#/morphemes/index.ts";
import type { Morpheme, Tokenizer } from "#/morphemes/index.ts";
import { blockSentences, isComma, isSpace, isSymbol, isTrailingSymbol } from "#/sentences/index.ts";
import type { Inline, Sentence, Word } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.extensions */
const EXTENSIONS: ReadonlySet<string> = new Set([
  ".md",
  ".mdx",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".rs",
  ".css",
  ".html",
  ".txt",
  ".sh",
  ".typ",
  ".cs",
  ".lock",
  ".sql",
  ".svg",
  ".xml",
  ".csv",
  ".ini",
  ".env",
]);

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.file-name-symbols */
const FILE_NAME_SYMBOLS: ReadonlySet<string> = new Set([".", "/", "-", "_", "@", "~"]);

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.link-base */
const LINK_BASE = "file:///";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.unknown */
const UNKNOWN = "UNKNOWN";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.particle */
const PARTICLE = "助詞";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.topic-particle */
const TOPIC_PARTICLE = "係助詞";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.verb */
const VERB = "動詞";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.auxiliary */
const AUXILIARY = "助動詞";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.plain-form */
const PLAIN_FORM = "基本形";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.continuative-form */
const CONTINUATIVE_FORM = "連用形";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.topic */
const TOPIC = "は";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.at */
const AT = "に";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.be */
const BE = "ある";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.polite */
const POLITE = "ます";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.and */
const AND = "と";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.message */
const MESSAGE =
  "内容の置き場所を「〜は〜にある」と書くのは不自然な日本語です。「〜は [ファイル] に書いてある」「〜は [ファイル] を読む」のように、動詞で書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.unit */
type Unit =
  | { readonly kind: "file" }
  | { readonly kind: "morpheme"; readonly morpheme: Morpheme }
  | { readonly kind: "other" };

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.morpheme-word */
type MorphemeWord = Extract<Word, { readonly kind: "morpheme" }>;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.test */
type Test = (morpheme: Morpheme) => boolean;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.is-file-node */
type IsFileNode = (node: Inline) => boolean;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.file */
const FILE: Unit = { kind: "file" };

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.other */
const OTHER: Unit = { kind: "other" };

const isFileName = (name: string): boolean =>
  pipe(
    extensionOf(name),
    Option.exists((extension) => EXTENSIONS.has(Str.toLowerCase(extension))),
  );

const isFileLink = (url: string): boolean =>
  !URL.canParse(url) && isFileName(new URL(url, LINK_BASE).pathname);

const fileNodeOf =
  (code: string): IsFileNode =>
  (node) =>
    (Predicate.hasProperty(node, "url") && Predicate.isString(node.url) && isFileLink(node.url)) ||
    (node.type === code &&
      Predicate.hasProperty(node, "value") &&
      Predicate.isString(node.value) &&
      isFileName(node.value));

const isFileNameSymbol = (char: string): boolean => FILE_NAME_SYMBOLS.has(char);

const isNamePart = (morpheme: Morpheme): boolean =>
  morpheme.word_type === UNKNOWN &&
  (!isSymbol(morpheme) || pipe(Str.split(morpheme.surface_form, ""), Arr.every(isFileNameSymbol)));

const isNamePartAt =
  (at: number) =>
  (word: Word): word is MorphemeWord =>
    word.kind === "morpheme" && word.at === at && isNamePart(word.morpheme);

const unitOf =
  (isFileNode: IsFileNode) =>
  (word: Word): Unit => {
    if (word.kind === "morpheme") {
      return { kind: "morpheme", morpheme: word.morpheme };
    }
    if (isFileNode(word.node)) {
      return FILE;
    }
    return OTHER;
  };

const nameOf = (name: readonly MorphemeWord[]): string =>
  pipe(
    name,
    Arr.map(({ morpheme }) => morpheme.surface_form),
    Arr.join(""),
  );

const unitsOf = (isFileNode: IsFileNode, words: readonly Word[]): readonly Unit[] =>
  Arr.flatten(
    Arr.chop(words, (rest): readonly [readonly Unit[], readonly Word[]] => {
      const head = Arr.headNonEmpty(rest);
      const [name, after] = Arr.span(rest, isNamePartAt(head.at));
      if (!Arr.isReadonlyArrayNonEmpty(name)) {
        return [[unitOf(isFileNode)(head)], Arr.tailNonEmpty(rest)];
      }
      if (isFileName(nameOf(name))) {
        return [[FILE], after];
      }
      return [pipe(name, Arr.map(unitOf(isFileNode))), after];
    }),
  );

const isMorpheme =
  (test: Test) =>
  (unit: Unit): boolean =>
    unit.kind === "morpheme" && test(unit.morpheme);

const isFile = (unit: Unit): boolean => unit.kind === "file";

const isAt: Test = (morpheme) => morpheme.pos === PARTICLE && morpheme.basic_form === AT;

const isBe =
  (form: string): Test =>
  (morpheme) =>
    morpheme.pos === VERB && morpheme.basic_form === BE && morpheme.conjugated_form === form;

const isPolite: Test = (morpheme) =>
  morpheme.pos === AUXILIARY &&
  morpheme.basic_form === POLITE &&
  morpheme.conjugated_form === PLAIN_FORM;

const isTopic: Test = (morpheme) =>
  morpheme.pos === PARTICLE &&
  morpheme.pos_detail_1 === TOPIC_PARTICLE &&
  morpheme.basic_form === TOPIC;

const isJoint: Test = (morpheme) =>
  isComma(morpheme) || (morpheme.pos === PARTICLE && morpheme.basic_form === AND);

const isBreak: Test = (morpheme) => isSpace(morpheme) || isComma(morpheme);

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.located */
const LOCATED: readonly (readonly Test[])[] = [
  [isAt, isBe(PLAIN_FORM)],
  [isAt, isBe(CONTINUATIVE_FORM), isPolite],
];

const withoutLast =
  (test: (unit: Unit) => boolean) =>
  (units: readonly Unit[]): Option.Option<readonly Unit[]> =>
    Arr.matchRight(units, {
      onEmpty: () => Option.none(),
      onNonEmpty: (init, last) =>
        pipe(Option.some(last), Option.filter(test), Option.as<readonly Unit[]>(init)),
    });

const withoutTrailing =
  (test: (unit: Unit) => boolean) =>
  (units: readonly Unit[]): readonly Unit[] =>
    pipe(units, Arr.reverse, Arr.dropWhile(test), Arr.reverse);

const withoutSpaces = withoutTrailing(isMorpheme(isSpace));

const withoutFile = (units: readonly Unit[]): Option.Option<readonly Unit[]> =>
  withoutLast(isFile)(withoutSpaces(units));

const withoutTail =
  (units: readonly Unit[]) =>
  (tail: readonly Test[]): Option.Option<readonly Unit[]> =>
    Arr.reduceRight(tail, Option.some(units), (rest, test) => {
      const strip = withoutLast(isMorpheme(test));
      return pipe(rest, Option.flatMap(strip));
    });

const withoutLocated = (units: readonly Unit[]): Option.Option<readonly Unit[]> =>
  pipe(LOCATED, Arr.map(withoutTail(units)), Arr.getSomes, Arr.head);

const beforeChain = (units: readonly Unit[]): readonly Unit[] =>
  pipe(
    withoutLast(isMorpheme(isJoint))(withoutSpaces(units)),
    Option.flatMap(withoutFile),
    Option.match({ onNone: () => units, onSome: beforeChain }),
  );

const lastClause = (units: readonly Unit[]): readonly Unit[] =>
  pipe(
    units,
    withoutTrailing(isMorpheme(isBreak)),
    Arr.reverse,
    Arr.takeWhile((unit) => !isMorpheme(isComma)(unit)),
    Arr.reverse,
  );

const isTopicClause = (clause: readonly Unit[]): boolean =>
  pipe(clause, Arr.some(isMorpheme(isTopic))) && !pipe(clause, Arr.some(isFile));

const isLocatedAtFile = (units: readonly Unit[]): boolean => {
  const trimmed = withoutTrailing(isMorpheme(isTrailingSymbol))(units);
  return pipe(
    withoutLocated(trimmed),
    Option.flatMap(withoutFile),
    Option.map(beforeChain),
    Option.map(lastClause),
    Option.exists(isTopicClause),
  );
};

const violations = (isFileNode: IsFileNode, sentences: readonly Sentence[]): readonly Sentence[] =>
  pipe(
    sentences,
    Arr.filter(({ words }) => isLocatedAtFile(unitsOf(isFileNode, words))),
  );

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.rule */
export const noNiAruFile: TextlintRuleModule = (context) => {
  const { Syntax, RuleError, report, locator } = context;
  const whole: ReadonlySet<string> = new Set([Syntax.Link, Syntax.LinkReference]);
  const isFileNode = fileNodeOf(Syntax.Code);
  return {
    [Syntax.Paragraph]: (node: TxtParagraphNode): Promise<void> => {
      const reportAll = (tokenizer: Tokenizer): void => {
        for (const { range } of violations(
          isFileNode,
          blockSentences({ tokenizer, whole }, node),
        )) {
          report(node, new RuleError(MESSAGE, { padding: locator.range(range) }));
        }
      };
      return Effect.promise(getTokenizer).pipe(Effect.map(reportAll), Effect.runPromise);
    },
  };
};

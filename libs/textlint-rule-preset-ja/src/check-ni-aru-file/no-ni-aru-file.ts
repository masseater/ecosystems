import { JSON_EXTENSION, MARKDOWN_EXTENSION, SCRIPT_EXTENSIONS } from "@r_masseater/glossary";
import { baseName, extensionOf } from "@r_masseater/quinvaro";
import type {
  TxtDefinitionNode,
  TxtDocumentNode,
  TxtNode,
  TxtParagraphNode,
  TxtParentNode,
} from "@textlint/ast-node-types";
import type { TextlintRuleModule } from "@textlint/types";
import { Array as Arr, Effect, Option, Predicate, Result, String as Str, pipe } from "effect";

import {
  isAuxiliary,
  isNoun,
  isParticle,
  isPlainForm,
  isTopicMarker,
  isVerb,
} from "#/morphemes/index.ts";
import type { Morpheme } from "#/morphemes/index.ts";
import {
  UNKNOWN,
  blockSentences,
  isComma,
  isSpace,
  isSymbol,
  isTrailingSymbol,
  reporterOf,
} from "#/sentences/index.ts";
import type { Inline, Search, Word } from "#/sentences/index.ts";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.extensions */
const EXTENSIONS: ReadonlySet<string> = new Set([
  MARKDOWN_EXTENSION,
  ".mdx",
  ...SCRIPT_EXTENSIONS,
  JSON_EXTENSION,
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
const LINK_BASE = "https://example.invalid";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.continuative-form */
const CONTINUATIVE_FORM = "連用形";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.at */
const AT = "に";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.be */
const BE = "ある";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.place */
const PLACE = "にあ";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.polite */
const POLITE = "ます";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.and */
const AND = "と";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.message */
const MESSAGE =
  "内容の置き場所を「〜は〜にある」と書くのは不自然な日本語です。AI に読ませる文書では「〜は [ファイル] も読むこと」、ほかの文書では「〜は [ファイル] に書いてある」のように、動詞で書き直してください。";

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.unit */
type Unit =
  | { readonly kind: "file" }
  | { readonly kind: "morpheme"; readonly morpheme: Morpheme }
  | { readonly kind: "other" };

type MorphemeWord = Extract<Word, { readonly kind: "morpheme" }>;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.test */
type Test = (morpheme: Morpheme) => boolean;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.is-file-node */
type IsFileNode = (node: Inline) => boolean;

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.file */
const FILE: Unit = { kind: "file" };

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.other */
const OTHER: Unit = { kind: "other" };

const isFileName = (name: string): boolean => {
  const lowercase = Str.toLowerCase(name);
  return pipe(
    extensionOf(lowercase),
    Option.match({
      onNone: () => EXTENSIONS.has(baseName(lowercase)),
      onSome: (extension) => EXTENSIONS.has(extension),
    }),
  );
};

const isFileLink = (url: string): boolean =>
  pipe(
    Result.getSuccess(Result.try(() => new URL(url, LINK_BASE))),
    Option.filter(({ origin }) => origin === LINK_BASE),
    Option.exists(({ pathname }) => isFileName(pathname)),
  );

const isParent = (node: TxtNode): node is TxtParentNode =>
  Predicate.hasProperty(node, "children") && Arr.isArray(node.children);

const nodesIn = (node: TxtNode): readonly TxtNode[] => {
  if (isParent(node)) {
    return [node, ...pipe(node.children, Arr.flatMap(nodesIn))];
  }
  return [node];
};

const isDefinition = (node: TxtNode): node is TxtDefinitionNode =>
  node.type === "Definition" &&
  Predicate.hasProperty(node, "identifier") &&
  Predicate.isString(node.identifier) &&
  Predicate.hasProperty(node, "url") &&
  Predicate.isString(node.url);

const isParagraph = (node: TxtNode): node is TxtParagraphNode => node.type === "Paragraph";

const definitionOf = (node: TxtNode): readonly (readonly [string, string])[] => {
  if (isDefinition(node)) {
    return [[node.identifier, node.url]];
  }
  return [];
};

const definitionsIn = (node: TxtNode): ReadonlyMap<string, string> =>
  new Map(pipe(nodesIn(node), Arr.flatMap(definitionOf), Arr.reverse));

const paragraphsIn = (node: TxtNode): readonly TxtParagraphNode[] =>
  pipe(nodesIn(node), Arr.filter(isParagraph));

const stringPropertyOf = (node: Inline, name: string): Option.Option<string> => {
  if (!Predicate.hasProperty(node, name)) {
    return Option.none();
  }
  const value = node[name];
  if (!Predicate.isString(value)) {
    return Option.none();
  }
  return Option.some(value);
};

const isFileLinkNode = (node: Inline): boolean =>
  pipe(stringPropertyOf(node, "url"), Option.exists(isFileLink));

const isFileReferenceNode = (
  node: Inline,
  linkReference: string,
  definitions: ReadonlyMap<string, string>,
): boolean =>
  node.type === linkReference &&
  pipe(
    stringPropertyOf(node, "identifier"),
    Option.flatMap((identifier) => Option.fromUndefinedOr(definitions.get(identifier))),
    Option.exists(isFileLink),
  );

const isFileCodeNode = (node: Inline, code: string): boolean =>
  node.type === code && pipe(stringPropertyOf(node, "value"), Option.exists(isFileName));

const fileNodeOf =
  (code: string, linkReference: string, definitions: ReadonlyMap<string, string>): IsFileNode =>
  (node) =>
    isFileLinkNode(node) ||
    isFileReferenceNode(node, linkReference, definitions) ||
    isFileCodeNode(node, code);

const isNamePart = (morpheme: Morpheme): boolean =>
  isNoun(morpheme) ||
  (morpheme.word_type === UNKNOWN && !isSymbol(morpheme)) ||
  pipe(
    Str.split(morpheme.surface_form, ""),
    Arr.every((char) => FILE_NAME_SYMBOLS.has(char)),
  );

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

const isAt: Test = (morpheme) => isParticle(morpheme) && morpheme.basic_form === AT;

const isBe =
  (isForm: Test): Test =>
  (morpheme) =>
    isVerb(morpheme) && morpheme.basic_form === BE && isForm(morpheme);

const isContinuativeForm: Test = ({ conjugated_form }) => conjugated_form === CONTINUATIVE_FORM;

const isPolite: Test = (morpheme) =>
  isAuxiliary(morpheme) && morpheme.basic_form === POLITE && isPlainForm(morpheme);

const isJoint: Test = (morpheme) =>
  isComma(morpheme) || (isParticle(morpheme) && morpheme.basic_form === AND);

const isBreak: Test = (morpheme) => isSpace(morpheme) || isComma(morpheme);

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.located */
const LOCATED: readonly (readonly Test[])[] = [
  [isAt, isBe(isPlainForm)],
  [isAt, isBe(isContinuativeForm), isPolite],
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
  pipe(clause, Arr.some(isMorpheme(isTopicMarker))) && !pipe(clause, Arr.some(isFile));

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

/** @hime5 textlint-rule-preset-ja.no-ni-aru-file.rule */
export const noNiAruFile: TextlintRuleModule = (context) => {
  const { Syntax } = context;
  const search: Search = {
    whole: new Set([Syntax.Link, Syntax.LinkReference]),
    sought: [PLACE],
  };
  return {
    [Syntax.Document]: (node: TxtDocumentNode): Promise<void> => {
      const isFileNode = fileNodeOf(Syntax.Code, Syntax.LinkReference, definitionsIn(node));
      const report = reporterOf(context, ({ words }) => {
        if (isLocatedAtFile(unitsOf(isFileNode, words))) {
          return [MESSAGE];
        }
        return [];
      });
      return Effect.runPromise(
        Effect.forEach(
          paragraphsIn(node),
          (paragraph) => Effect.promise(() => report(paragraph, blockSentences(search, paragraph))),
          { concurrency: 1, discard: true },
        ),
      );
    },
  };
};

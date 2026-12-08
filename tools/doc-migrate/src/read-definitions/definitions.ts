import {
  isEnumDeclaration,
  isFunctionDeclaration,
  isInterfaceDeclaration,
  isSourceFile,
  isTypeAliasDeclaration,
  isVariableStatement,
} from "@r_masseater/repo-kit/compiler";
import type { API, Node, SourceFile } from "@r_masseater/repo-kit/compiler";
import { descendantsOf, POSITION_BASE } from "@r_masseater/repo-kit/syntax";
import { Array as Arr, Number as Num, Option, String as Str, pipe } from "effect";

export interface DocBlock {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface Definition {
  readonly line: number;
  readonly docLine: number;
  readonly endLine: number;
  readonly start: number;
  readonly indent: string;
  readonly kind: string;
  readonly name: string;
  readonly doc: Option.Option<DocBlock>;
  readonly code: string;
}

/** @hime5 doc-migrate.code-lines How many lines of a definition the materials show before cutting it short. */
const CODE_LINES = 30;

/** @hime5 doc-migrate.trailing-doc A JSDoc block followed by nothing but whitespace, at the end of the text before a definition. */
const TRAILING_DOC = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/u;

const isDefinition = (node: Node): boolean =>
  (isVariableStatement(node) && isSourceFile(node.parent)) ||
  isFunctionDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node);

const kindOf = (node: Node): string => {
  if (isVariableStatement(node)) {
    return Option.fromUndefinedOr(node.declarationList.getFirstToken()).pipe(
      Option.match({ onNone: () => "const", onSome: (token) => token.getText() }),
    );
  }
  if (isFunctionDeclaration(node)) {
    return "function";
  }
  if (isInterfaceDeclaration(node)) {
    return "interface";
  }
  if (isTypeAliasDeclaration(node)) {
    return "type";
  }
  return "enum";
};

const nameOf = (node: Node): string => {
  if (isVariableStatement(node)) {
    return pipe(
      Arr.fromIterable(node.declarationList.declarations),
      Arr.map((declaration) => declaration.name.getText()),
      Arr.join(", "),
    );
  }
  if (
    isFunctionDeclaration(node) ||
    isInterfaceDeclaration(node) ||
    isTypeAliasDeclaration(node) ||
    isEnumDeclaration(node)
  ) {
    return Option.fromUndefinedOr(node.name).pipe(
      Option.match({ onNone: () => "default", onSome: (name) => name.getText() }),
    );
  }
  return "default";
};

const docOf = (source: string, node: Node, start: number): Option.Option<DocBlock> => {
  const leading = Str.slice(node.pos, start)(source);
  return pipe(
    Option.fromNullishOr(TRAILING_DOC.exec(leading)),
    Option.map((match) => {
      const docStart = node.pos + match.index;
      const [found] = match;
      const text = Str.trimEnd(found);
      return { start: docStart, end: docStart + text.length, text };
    }),
  );
};

const codeOf = (text: string): string => {
  const lines = Str.split(text, "\n");
  if (lines.length <= CODE_LINES) {
    return text;
  }
  const shown = Arr.take(lines, CODE_LINES);
  return Arr.join(Arr.append(shown, `… (${lines.length - CODE_LINES} more lines)`), "\n");
};

const definitionOf =
  (sourceFile: SourceFile) =>
  (node: Node): Definition => {
    const source = sourceFile.text;
    const start = node.getStart(sourceFile);
    const position = sourceFile.getLineAndCharacterOfPosition(start);
    const lineStart = start - position.character;
    const doc = docOf(source, node, start);
    const line = position.line + POSITION_BASE;
    return {
      line,
      docLine: Option.match(doc, {
        onNone: () => line,
        onSome: (block) =>
          sourceFile.getLineAndCharacterOfPosition(block.start).line + POSITION_BASE,
      }),
      endLine: sourceFile.getLineAndCharacterOfPosition(node.end).line + POSITION_BASE,
      start,
      indent: Str.slice(lineStart, start)(source),
      kind: kindOf(node),
      name: nameOf(node),
      doc,
      code: codeOf(node.getText(sourceFile)),
    };
  };

/** @internal */
export const definitionsIn =
  (api: API) =>
  (file: string, source: string): readonly Definition[] => {
    const retained = api.createSourceFile(file, source);
    const definitions = pipe(
      descendantsOf(retained.sourceFile),
      Arr.filter(isDefinition),
      Arr.map(definitionOf(retained.sourceFile)),
    );
    retained.dispose();
    return definitions;
  };

/** @internal */
export const definitionAt =
  (definitions: readonly Definition[]) =>
  (line: number): Option.Option<Definition> =>
    pipe(
      definitions,
      Arr.findFirst((definition) =>
        Num.between(line, { minimum: definition.docLine, maximum: definition.line }),
      ),
      Option.orElse(() =>
        pipe(
          definitions,
          Arr.filter((definition) =>
            Num.between(line, { minimum: definition.line, maximum: definition.endLine }),
          ),
          Arr.last,
        ),
      ),
    );

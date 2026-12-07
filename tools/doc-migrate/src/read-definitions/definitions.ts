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

/** A JSDoc block that sits right above a definition, by its offsets in the file. */
export interface DocBlock {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** A definition that the description and concept-tag checks look at, with the text around it. */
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

/**
 * How many lines of a definition the materials show before cutting it short.
 * @ya145 doc-migrate.code-lines
 */
const CODE_LINES = 30;

/**
 * A JSDoc block followed by nothing but whitespace, at the end of the text before a definition.
 * @ya145 doc-migrate.trailing-doc
 */
const TRAILING_DOC = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/u;

/** Tells whether a node is a definition that the checks require a JSDoc on. */
const isDefinition = (node: Node): boolean =>
  (isVariableStatement(node) && isSourceFile(node.parent)) ||
  isFunctionDeclaration(node) ||
  isInterfaceDeclaration(node) ||
  isTypeAliasDeclaration(node) ||
  isEnumDeclaration(node);

/** Names the keyword that declares a definition, such as const, function or interface. */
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

/** Names what a definition declares, joining the names of a statement that declares several. */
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

/** Finds the JSDoc block right above a definition, if there is one. */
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

/** Shows the first lines of a definition, with a note of how many lines were cut. */
const codeOf = (text: string): string => {
  const lines = Str.split(text, "\n");
  if (lines.length <= CODE_LINES) {
    return text;
  }
  const shown = Arr.take(lines, CODE_LINES);
  return Arr.join(Arr.append(shown, `… (${lines.length - CODE_LINES} more lines)`), "\n");
};

/** Reads a definition node into the place, names and text that the migration needs. */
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

/**
 * Lists the definitions of a file that the description and concept-tag checks look at.
 * @internal
 */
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

/**
 * Finds the definition that a check reports at a line: the one that starts there or whose JSDoc
 * covers it, else the innermost one around it.
 * @internal
 */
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

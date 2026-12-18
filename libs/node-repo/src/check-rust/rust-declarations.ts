import { fileURLToPath } from "node:url";

import treeSitter from "@vscode/tree-sitter-wasm";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { RustFileFailed } from "#/check-rust/rust-file-failed.ts";

/** @hime5 node-repo.rust-declarations.declaration */
export interface Declaration {
  readonly name: string;
  readonly line: number;
}

/** @hime5 node-repo.rust-declarations.rust-grammar */
const RUST_GRAMMAR = "@vscode/tree-sitter-wasm/wasm/tree-sitter-rust.wasm";

/** @hime5 node-repo.rust-declarations.declaration-kinds */
const DECLARATION_KINDS = ["struct_item", "enum_item", "type_item", "const_item", "static_item"];

/** @hime5 node-repo.rust-declarations.name-field */
const NAME_FIELD = "name";

/** @hime5 node-repo.rust-declarations.next-line */
const NEXT_LINE = 1;

/** @hime5 node-repo.rust-declarations.parser */
const PARSER = "parser";

/** @hime5 node-repo.rust-declarations.parsers */
const parsers = new Map<string, Promise<void>>();

/** @hime5 node-repo.rust-declarations.grammars */
const grammars = new Map<string, Promise<treeSitter.Language>>();

const unreadable = (cause: unknown): RustFileFailed =>
  RustFileFailed.make({ message: `could not load the Rust grammar: ${String(cause)}` });

/** @hime5 node-repo.rust-declarations.load-rust */
const loadRust = pipe(
  Effect.tryPromise({
    try: () => parsers.getOrInsertComputed(PARSER, () => treeSitter.Parser.init()),
    catch: unreadable,
  }),
  Effect.andThen(
    Effect.tryPromise({
      try: () =>
        grammars.getOrInsertComputed(RUST_GRAMMAR, () =>
          treeSitter.Language.load(fileURLToPath(import.meta.resolve(RUST_GRAMMAR))),
        ),
      catch: unreadable,
    }),
  ),
);

const declarationOf = (node: treeSitter.Node): Option.Option<Declaration> =>
  Option.map(Option.fromNullishOr(node.childForFieldName(NAME_FIELD)), ({ text }) => ({
    name: text,
    line: node.startPosition.row + NEXT_LINE,
  }));

const declarationsIn = (root: treeSitter.Node): readonly Declaration[] =>
  pipe(
    root.descendantsOfType(DECLARATION_KINDS),
    Arr.flatMap((node) =>
      pipe(Option.fromNullishOr(node), Option.flatMap(declarationOf), Option.toArray),
    ),
  );

const parsed =
  (source: string) =>
  (language: treeSitter.Language): readonly Declaration[] => {
    const parser = new treeSitter.Parser();
    parser.setLanguage(language);
    const tree = parser.parse(source);
    parser.delete();
    return pipe(
      Option.fromNullishOr(tree),
      Option.map((read) => {
        const found = declarationsIn(read.rootNode);
        read.delete();
        return found;
      }),
      Option.getOrElse((): readonly Declaration[] => []),
    );
  };

export const rustDeclarations = (
  source: string,
): Effect.Effect<readonly Declaration[], RustFileFailed> =>
  pipe(loadRust, Effect.map(parsed(source)));

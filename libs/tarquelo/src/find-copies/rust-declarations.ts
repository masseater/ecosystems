import { fileURLToPath } from "node:url";

import { once } from "@r_masseater/quinvaro";
import type treeSitter from "@vscode/tree-sitter-wasm";
import { Array as Arr, Effect, Option, pipe } from "effect";

/** @hime5 tarquelo.rust-declarations.declaration */
interface Declaration {
  readonly name: string;
  readonly line: number;
}

/** @hime5 tarquelo.rust-declarations.rust-grammar */
const RUST_GRAMMAR = "@vscode/tree-sitter-wasm/wasm/tree-sitter-rust.wasm";

/** @hime5 tarquelo.rust-declarations.declaration-kinds */
const DECLARATION_KINDS = ["struct_item", "enum_item", "type_item", "const_item", "static_item"];

/** @hime5 tarquelo.rust-declarations.name-field */
const NAME_FIELD = "name";

/** @hime5 tarquelo.rust-declarations.next-line */
const NEXT_LINE = 1;

/** @hime5 tarquelo.rust-declarations.load */
const loaded = once(() =>
  Effect.runPromise(
    Effect.gen(function* load() {
      const { default: wasm } = yield* Effect.promise(() => import("@vscode/tree-sitter-wasm"));
      yield* Effect.promise(() => wasm.Parser.init());
      const grammar = fileURLToPath(import.meta.resolve(RUST_GRAMMAR));
      const language = yield* Effect.promise(() => wasm.Language.load(grammar));
      return { parser: wasm.Parser, language };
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

/** @internal */
export const rustDeclarations = (source: string): Effect.Effect<readonly Declaration[]> =>
  Effect.promise(loaded).pipe(
    Effect.map(({ parser: Parser, language }) => {
      const parser = new Parser();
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
    }),
  );

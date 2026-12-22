import { Array as Arr, Effect, Record as Rec, Schema, pipe } from "effect";

/** @hime5 quorvane.language.violation */
export interface Violation {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

/** @hime5 quorvane.language.rule */
export interface Rule<Root> {
  readonly name: string;
  readonly describe: string;
  readonly check: (root: Root) => readonly Violation[];
}

/** @hime5 quorvane.language.node */
export type Node = Schema.Top & { readonly fields: Schema.Struct.Fields };

/** @hime5 quorvane.language.definition */
export interface Language<Root = unknown> {
  readonly name: string;
  readonly from: string;
  readonly nodes: Readonly<Record<string, Node>>;
  readonly root: string;
  readonly schema: Schema.Decoder<Root>;
  readonly rules: readonly Rule<Root>[];
  readonly outputs: Readonly<Record<string, (root: Root) => string>>;
}

export const defineLanguage = <Root>(language: Language<Root>): Language<Root> => language;

const jsonOf = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const describedNode = Effect.fn(function* describedNode([name, node]: readonly [string, Node]) {
  const document = Schema.toJsonSchemaDocument(node, { onExcessProperty: "error" });
  const json = yield* jsonOf(document.schema);
  return `- ${name}: ${json}`;
});

export const guideOf = Effect.fn(function* guideOf<Root>(language: Language<Root>) {
  const described = pipe(Rec.toEntries(language.nodes), Arr.map(describedNode));
  const nodes = yield* Effect.all(described, { concurrency: 1 });
  const rules = pipe(
    language.rules,
    Arr.map((rule) => `- ${rule.describe}`),
  );
  return pipe(
    [
      `A ${language.name} file is TypeScript with only these forms:`,
      `- one import of names from "${language.from}"`,
      `- one \`export default ${language.root}({ ... })\``,
      "- inside it: string, number, boolean and null literals, template literals without placeholders, arrays, object literals and the calls below",
      "",
      "Calls and the JSON Schema of their single argument:",
      ...nodes,
      "",
      "Rules:",
      ...rules,
    ],
    Arr.join("\n"),
  );
});

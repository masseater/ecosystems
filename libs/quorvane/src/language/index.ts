import { Array as Arr, Effect, Record as Rec, Schema, pipe } from "effect";

/** @hime5 quorvane.language.violation */
export interface Violation {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

export interface Rule<Root> {
  readonly name: string;
  readonly describe: string;
  readonly check: (root: Root) => readonly Violation[];
}

/** @hime5 quorvane.language.node */
export type Node = Schema.Top & { readonly fields: Schema.Struct.Fields };

export interface Language<Root = unknown> {
  readonly name: string;
  readonly from: string;
  readonly nodes: Readonly<Record<string, Node>>;
  readonly roots: readonly string[];
  readonly schema: Schema.Decoder<Root>;
  readonly rules: readonly Rule<Root>[];
  readonly outputs: Readonly<Record<string, (root: Root) => string>>;
}

export const defineLanguage = <Root>(language: Language<Root>): Language<Root> => language;

/** @hime5 quorvane.language.tag-field */
export const TAG_FIELD = "_tag";

const jsonOf = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const definitionsOf = ({
  definitions,
}: ReturnType<typeof Schema.toJsonSchemaDocument>): { readonly $defs?: typeof definitions } => {
  if (Rec.isEmptyReadonlyRecord(definitions)) {
    return {};
  }
  return { $defs: definitions };
};

const describedNode = Effect.fn(function* describedNode([name, node]: readonly [string, Node]) {
  const written = Schema.Struct(Rec.remove(node.fields, TAG_FIELD));
  const document = Schema.toJsonSchemaDocument(written, { onExcessProperty: "error" });
  const json = yield* jsonOf({ ...document.schema, ...definitionsOf(document) });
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
      `- one \`export default\` of ${pipe(
        language.roots,
        Arr.map((root) => `\`${root}({ ... })\``),
        Arr.join(" or "),
      )}`,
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

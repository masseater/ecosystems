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

const documentOf = ({ fields }: Node): ReturnType<typeof Schema.toJsonSchemaDocument> =>
  Schema.toJsonSchemaDocument(Schema.Struct(Rec.remove(fields, TAG_FIELD)), {
    onExcessProperty: "error",
  });

const describedOnce = Effect.fn(function* describedOnce(
  schemas: Readonly<Record<string, unknown>>,
) {
  const written = yield* Effect.forEach(
    Rec.toEntries(schemas),
    ([name, schema]) => jsonOf(schema).pipe(Effect.map((json) => ({ name, json }))),
    { concurrency: 1 },
  );
  return pipe(
    written,
    Arr.groupBy(({ json }) => json),
    Rec.toEntries,
    Arr.map(([json, alike]) => {
      const names = pipe(
        alike,
        Arr.map(({ name }) => name),
        Arr.join(", "),
      );
      return `- ${names}: ${json}`;
    }),
  );
});

const section = (title: string, lines: readonly string[]): readonly string[] => {
  if (Arr.isReadonlyArrayEmpty(lines)) {
    return [];
  }
  return ["", title, ...lines];
};

export const guideOf = Effect.fn(function* guideOf<Root>(language: Language<Root>) {
  const documents = pipe(language.nodes, Rec.map(documentOf));
  const calls = yield* describedOnce(
    pipe(
      documents,
      Rec.map(({ schema }) => schema),
    ),
  );
  const definitions = pipe(
    Rec.values(documents),
    Arr.flatMap((document) => Rec.toEntries(document.definitions)),
    Arr.filter(([name]) => !Rec.has(language.nodes, name)),
    Rec.fromEntries,
  );
  const shared = yield* describedOnce(definitions);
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
      ...section("Calls and the JSON Schema of their single argument:", calls),
      ...section("Definitions, where a $ref to the name of a call is that call:", shared),
      ...section("Rules:", rules),
    ],
    Arr.join("\n"),
  );
});

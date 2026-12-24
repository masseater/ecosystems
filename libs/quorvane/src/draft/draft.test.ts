import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { defineLanguage } from "#/language/index.ts";

import { checkDraft } from "./index.ts";

/** @hime5 quorvane.draft.test-item-node */
const Item = Schema.Struct({ id: Schema.String, detail: Schema.optionalKey(Schema.String) });
/** @hime5 quorvane.draft.test-list-node */
const List = Schema.Struct({ items: Schema.Array(Item) });

/** @hime5 quorvane.draft.test-list-language */
const list = defineLanguage<typeof List.Type>({
  name: "list",
  from: "list",
  nodes: { list: List, item: Item },
  roots: ["list"],
  schema: List,
  rules: [],
  outputs: {},
});

/** @hime5 quorvane.draft.test-amounts-node */
const Amounts = Schema.Struct({ values: Schema.Array(Schema.Finite) });

/** @hime5 quorvane.draft.test-amounts-language */
const amounts = defineLanguage<typeof Amounts.Type>({
  name: "amounts",
  from: "amounts",
  nodes: { amounts: Amounts },
  roots: ["amounts"],
  schema: Amounts,
  rules: [],
  outputs: {},
});

/** @hime5 quorvane.draft.test-negative-amount */
const NEGATIVE = -1.5;

const amountsOf = (values: string): string =>
  `import { amounts } from "amounts";\nexport default amounts({ values: ${values} });\n`;

const draftOf = (items: string): string =>
  `import { list, item } from "list";\nexport default list({ items: [\n${items}\n] });\n`;

const messagesOf = Effect.fn(function* messagesOf(source: string) {
  const { diagnostics } = yield* checkDraft(list, source, "a.ts");
  return pipe(
    diagnostics,
    Arr.map(({ line, column, message }) => `${String(line)}:${String(column)} ${message}`),
  );
});

describe(checkDraft, () => {
  it.effect("reads the values of a draft without running it", () =>
    Effect.gen(function* readsTheValuesOfADraftWithoutRunningIt() {
      const { value } = yield* checkDraft(list, draftOf('item({ id: "a" })'), "a.ts");

      expect(Option.getOrNull(value)).toStrictEqual({ items: [{ id: "a" }] });
    }),
  );

  it.effect("reads a template literal without placeholders as a string", () =>
    Effect.gen(function* readsATemplateLiteralWithoutPlaceholdersAsAString() {
      const { value } = yield* checkDraft(list, draftOf("item({ id: `a\\nb` })"), "a.ts");

      expect(Option.getOrNull(value)).toStrictEqual({ items: [{ id: "a\nb" }] });
    }),
  );

  it.effect("reads a negative number", () =>
    Effect.gen(function* readsANegativeNumber() {
      const { value } = yield* checkDraft(amounts, amountsOf("[-1.5]"), "a.ts");

      expect(Option.getOrNull(value)).toStrictEqual({ values: [NEGATIVE] });
    }),
  );

  it.effect("reports an unknown key at its position with the nearest name", () =>
    Effect.gen(function* reportsAnUnknownKeyAtItsPositionWithTheNearestName() {
      const messages = yield* messagesOf(draftOf('item({ id: "a", detial: "x" })'));

      expect(messages).toStrictEqual([
        "3:17 'detial' does not exist in item. Did you mean 'detail'?",
      ]);
    }),
  );

  it.effect("reports a schema mismatch at the value", () =>
    Effect.gen(function* reportsASchemaMismatchAtTheValue() {
      const messages = yield* messagesOf(draftOf("item({ id: 1 })"));

      expect(messages).toStrictEqual([expect.stringContaining("3:8 items.0.id")]);
    }),
  );
});

describe("denied forms", () => {
  it.effect.each([
    ["a method call", draftOf("item({ id: names.join() })")],
    ["a spread", draftOf("...more")],
    ["a template with a placeholder", draftOf(Arr.join(["item({ id: `$", "{a}` })"], ""))],
    ["a computed key", draftOf('item({ ["id"]: "a" })')],
    ["a key written twice", draftOf('item({ id: "a", id: "b" })')],
    ["a call that was not imported", draftOf('other({ id: "a" })')],
    ["a negated string", draftOf('item({ id: -"1" })')],
    ["a call of an operator", draftOf('item({ id: !"1" })')],
    ["a cast", draftOf('item({ id: "a" as const })')],
    ["a switch-off comment", draftOf('// oxlint-disable\nitem({ id: "a" })')],
    ["a second statement", `${draftOf("")}const a = 1;`],
    ["no export", 'import { list } from "list";'],
    ["another import", `import x from "fs";\n${draftOf("")}`],
    ["a parse error", "export default list({"],
  ])("denies %s", ([, source]) =>
    Effect.gen(function* denies() {
      const messages = yield* messagesOf(source ?? "");

      expect(messages).not.toStrictEqual([]);
    }),
  );
});

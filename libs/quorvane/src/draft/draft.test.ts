import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { defineLanguage } from "#/language/index.ts";

import { checkDraft } from "./index.ts";

/** @hime5 quorvane.draft.test-item-node */
const Item = Schema.Struct({
  id: Schema.String,
  detail: Schema.optionalKey(Schema.String),
  place: Schema.optionalKey(Schema.Struct({ left: Schema.Finite })),
});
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
      const { value } = yield* checkDraft(
        list,
        draftOf('item({ id: "a", place: { left: -1.5 } })'),
        "a.ts",
      );

      expect(Option.getOrNull(value)).toStrictEqual({
        items: [{ id: "a", place: { left: -1.5 } }],
      });
    }),
  );

  it.effect("reports a schema mismatch at the value", () =>
    Effect.gen(function* reportsASchemaMismatchAtTheValue() {
      const messages = yield* messagesOf(draftOf("item({ id: 1 })"));

      expect(messages).toStrictEqual([expect.stringContaining("3:8 items.0.id")]);
    }),
  );
});

describe("positions", () => {
  it.effect.each([
    [
      "a call",
      'item({ id: "a", detial: "x" })',
      "3:17 items.0.detial: this key does not exist here. Did you mean 'detail'?",
    ],
    [
      "an object inside a call",
      'item({ id: "a", place: { left: 1, lfet: 2 } })',
      "3:35 items.0.place.lfet: this key does not exist here. Did you mean 'left'?",
    ],
    [
      "a call that has no key like it",
      'item({ id: "a", color: "x" })',
      "3:17 items.0.color: this key does not exist here. The keys are id, detail, place",
    ],
  ])("reports an unknown key of %s at its position", ([, item, message]) =>
    Effect.gen(function* reportsAnUnknownKeyAtItsPosition() {
      const messages = yield* messagesOf(draftOf(item ?? ""));

      expect(messages).toStrictEqual([message]);
    }),
  );

  it.effect("places a path, or its nearest written parent, for rules over several drafts", () =>
    Effect.gen(function* placesAPath() {
      const { positionOf } = yield* checkDraft(list, draftOf(""), "a.ts");

      expect(positionOf(["items"])).toStrictEqual({ line: 2, column: 23 });
      expect(positionOf(["title"])).toStrictEqual({ line: 2, column: 21 });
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
    ["a cast", draftOf('item({ id: "a" as const })')],
    ["a sign before a string", draftOf('item({ id: -"a" })')],
    ["arithmetic", draftOf('item({ id: "a", place: { left: 1 - 2 } })')],
    ["a tag written by hand", draftOf('item({ id: "a", _tag: "item" })')],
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

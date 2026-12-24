import { describe, expect, it } from "@effect/vitest";
import { Array as Arr, Effect, Schema, pipe } from "effect";

import { defineLanguage } from "#/language/index.ts";

import { checkDraft } from "./index.ts";

/** @hime5 quorvane.test.define-language.dish */
const Dish = Schema.Struct({ name: Schema.NonEmptyString, price: Schema.Finite });
/** @hime5 quorvane.test.define-language.menu */
const Menu = Schema.Struct({ dishes: Schema.NonEmptyArray(Dish) });

type Rule = Parameters<typeof checkDraft<typeof Menu.Type>>[0]["rules"][number];

const repeatedIn = ({ dishes }: typeof Menu.Type): readonly number[] =>
  pipe(
    dishes,
    Arr.map((dish, index) => ({ dish, index })),
    Arr.filter(({ dish, index }) =>
      pipe(
        Arr.take(dishes, index),
        Arr.some((earlier) => earlier.name === dish.name),
      ),
    ),
    Arr.map(({ index }) => index),
  );

/** @hime5 quorvane.test.define-language.menu-solutions */
const MENU_SOLUTIONS = {
  correct: (menu: typeof Menu.Type): ReturnType<Rule["check"]> =>
    pipe(
      repeatedIn(menu),
      Arr.map((index) => ({ path: ["dishes", index, "name"], message: "is on the menu twice" })),
    ),
  pointsAtTheDraft: (menu: typeof Menu.Type): ReturnType<Rule["check"]> =>
    pipe(
      repeatedIn(menu),
      Arr.map(() => ({ path: [], message: "a dish is on the menu twice" })),
    ),
};

/** @hime5 quorvane.test.define-language.draft */
const DRAFT = `import { dish, menu } from "./words.ts";

export default menu({
  dishes: [
    dish({ name: "Soup", price: 600 }),
    dish({ name: "Rice", price: 200 }),
    dish({ name: "Soup", price: 700 }),
  ],
});
`;

const placesWith = Effect.fn(function* placesWith(check: Rule["check"]) {
  const language = defineLanguage<typeof Menu.Type>({
    name: "menu",
    from: "./words.ts",
    nodes: { menu: Menu, dish: Dish },
    roots: ["menu"],
    schema: Menu,
    rules: [{ name: "own-names", describe: "every dish has its own name", check }],
    outputs: {},
  });
  const { diagnostics } = yield* checkDraft(language, DRAFT, "lunch.ts");
  return pipe(
    diagnostics,
    Arr.map(({ line, column }) => `${String(line)}:${String(column)}`),
  );
});

describe("skill task: define-language", () => {
  it.effect("a rule with the path of the name leads to the second dish of that name", () =>
    Effect.gen(function* leadsToTheSecondDish() {
      const places = yield* placesWith(MENU_SOLUTIONS.correct);

      expect(places).toStrictEqual(["7:12"]);
    }),
  );

  it.effect("a rule with an empty path leads only to the start of the menu", () =>
    Effect.gen(function* leadsOnlyToTheMenu() {
      const places = yield* placesWith(MENU_SOLUTIONS.pointsAtTheDraft);

      expect(places).toStrictEqual(["3:21"]);
    }),
  );
});

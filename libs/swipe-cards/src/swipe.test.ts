import { describe, expect, it } from "@effect/vitest";
import { checkDraft } from "@r_masseater/quorvane";
import plugin from "@r_masseater/swipe-cards/lint-plugin";
import { Array as Arr, Effect, Option, pipe } from "effect";

import { renderSwipe } from "./html.ts";
import { swipe } from "./language.ts";

const draftOf = (cards: string): string =>
  `import { deck, card } from "@r_masseater/swipe-cards";\nexport default deck({ title: "t", cards: [${cards}] });\n`;

describe("swipe", () => {
  it.effect("renders every card of a checked draft", () =>
    Effect.gen(function* rendersEveryCardOfACheckedDraft() {
      const source = draftOf('card({ id: "a", title: "<React>" })');
      const { value } = yield* checkDraft(swipe, source, "a.ts");
      const page = pipe(value, Option.map(renderSwipe));

      expect(Option.getOrElse(page, () => "")).toContain("<h2>&lt;React></h2>");
    }),
  );

  it.effect("reports an id that two cards share", () =>
    Effect.gen(function* reportsAnIdThatTwoCardsShare() {
      const twice = 'card({ id: "a", title: "x" }), card({ id: "a", title: "y" })';
      const { diagnostics } = yield* checkDraft(swipe, draftOf(twice), "a.ts");

      expect(
        pipe(
          diagnostics,
          Arr.map(({ code }) => code),
        ),
      ).toStrictEqual(["swipe/unique-card-id"]);
    }),
  );

  it.effect("refuses a deck without cards", () =>
    Effect.gen(function* refusesADeckWithoutCards() {
      const { value } = yield* checkDraft(swipe, draftOf(""), "a.ts");

      expect(Option.isNone(value)).toBe(true);
    }),
  );

  it("names its Oxlint plugin after the language", () => {
    expect(plugin.meta.name).toBe("swipe");
  });
});

import { defineLanguage } from "@r_masseater/quorvane";
import type { checkDraft } from "@r_masseater/quorvane";
import { Array as Arr, Option, pipe } from "effect";

import { renderSwipe } from "./html.ts";
import { CardSchema, DeckSchema } from "./vocabulary.ts";
import type { Deck } from "./vocabulary.ts";

type Violation = ReturnType<Parameters<typeof checkDraft>[0]["rules"][number]["check"]>[number];

export { card, deck } from "./vocabulary.ts";

const sharedIds = ({ cards }: Deck): readonly Violation[] =>
  pipe(
    cards,
    Arr.map((current, index) =>
      pipe(
        cards,
        Arr.take(index),
        Arr.findFirst((other) => other.id === current.id),
        Option.map(() => ({
          path: ["cards", index, "id"],
          message: `id "${current.id}" is used twice`,
        })),
      ),
    ),
    Arr.getSomes,
  );

/** @hime5 swipe-cards.language.swipe */
export const swipe = defineLanguage<Deck>({
  name: "swipe",
  from: "@r_masseater/swipe-cards",
  nodes: { deck: DeckSchema, card: CardSchema },
  root: "deck",
  schema: DeckSchema,
  rules: [
    {
      name: "unique-card-id",
      describe: "Every card id is different within a deck.",
      check: sharedIds,
    },
  ],
  outputs: { html: renderSwipe },
});

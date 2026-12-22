import { Schema } from "effect";

/** @hime5 swipe-cards.vocabulary.card */
export const CardSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  detail: Schema.optionalKey(Schema.String),
});

/** @hime5 swipe-cards.vocabulary.deck */
export const DeckSchema = Schema.Struct({
  title: Schema.NonEmptyString,
  yes: Schema.optionalKey(Schema.NonEmptyString),
  no: Schema.optionalKey(Schema.NonEmptyString),
  cards: Schema.NonEmptyArray(CardSchema),
});

export type Card = typeof CardSchema.Type;

export type Deck = typeof DeckSchema.Type;

export const card = (value: Card): Card => value;

export const deck = (value: Deck): Deck => value;

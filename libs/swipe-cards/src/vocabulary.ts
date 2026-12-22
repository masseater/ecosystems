import { Schema } from "effect";

export const CardSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  title: Schema.NonEmptyString,
  detail: Schema.optionalKey(Schema.String),
});

export const DeckSchema = Schema.Struct({
  title: Schema.NonEmptyString,
  yes: Schema.optionalKey(Schema.NonEmptyString),
  no: Schema.optionalKey(Schema.NonEmptyString),
  cards: Schema.NonEmptyArray(CardSchema),
});

/** @hime5 swipe-cards.vocabulary.card */
export type Card = typeof CardSchema.Type;

/** @hime5 swipe-cards.vocabulary.deck */
export type Deck = typeof DeckSchema.Type;

export const card = (value: Card): Card => value;

export const deck = (value: Deck): Deck => value;

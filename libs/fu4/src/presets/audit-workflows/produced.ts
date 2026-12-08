import { Array as Arr, Effect, pipe } from "effect";

import type { Drafts, Produced } from "#/presets/audit-workflows/audit.ts";

/**
 * Runs every pending part of an audit result at once.
 * @hime5 fu4.produced.unbounded
 */
const UNBOUNDED = { concurrency: "unbounded" } as const;

/** Tells whether an audit result is already computed rather than still an effect. */
const isReady = (part: Drafts | Effect.Effect<Drafts>): part is Drafts => !Effect.isEffect(part);

/** Treats any audit result as an effect, wrapping one that is already computed. */
export const pending = (part: Drafts | Effect.Effect<Drafts>): Effect.Effect<Drafts> => {
  if (isReady(part)) {
    return Effect.succeed(part);
  }
  return part;
};

/** Runs all parts of an audit result together and joins their findings. */
const allPending = (parts: readonly Produced[]): Effect.Effect<Drafts> => {
  const effects = pipe(parts, Arr.map(pending));
  return Effect.map(Effect.all(effects, UNBOUNDED), Arr.flatten);
};

/** Joins audit results, staying synchronous when every part is already computed. */
export const combined = (parts: readonly Produced[]): Produced => {
  const ready = pipe(parts, Arr.filter(isReady));
  if (ready.length === parts.length) {
    return Arr.flatten(ready);
  }
  return allPending(parts);
};

/** Audits each item and joins the results. */
export const producedBy =
  <Item>(each: (item: Item) => Produced) =>
  (items: readonly Item[]): Produced =>
    combined(pipe(items, Arr.map(each)));

import { Option, Predicate } from "effect";

/** Extracts the rules object of an upstream plugin config when it has one. */
export const rulesOf = (config: unknown): Option.Option<Readonly<Record<string, unknown>>> =>
  Option.liftPredicate(config, Predicate.hasProperty("rules")).pipe(
    Option.flatMap(({ rules }) => Option.liftPredicate(rules, Predicate.isReadonlyObject)),
  );

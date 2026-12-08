import { findPackageJSON } from "node:module";

import { Function as Fn, Option } from "effect";

/**
 * Argument count that marks a call of a dual function as data first.
 * @hime5 node-repo.find.data-first-arity
 */
const DATA_FIRST_ARITY = 2;

/** Finds a package manifest the way Node resolves it, without throwing. */
const found = Option.liftThrowable(findPackageJSON);

/** Finds the manifest of a package as Node would resolve it from a location. */
export const findPackageJson: {
  (base: string | URL): (specifier: string) => Option.Option<string>;
  (specifier: string, base: string | URL): Option.Option<string>;
} = Fn.dual(DATA_FIRST_ARITY, (specifier: string, base: string | URL): Option.Option<string> =>
  Option.flatMap(found(specifier, base), Option.fromNullishOr),
);

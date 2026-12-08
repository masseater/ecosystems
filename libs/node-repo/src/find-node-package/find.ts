import { findPackageJSON } from "node:module";

import { Function as Fn, Option } from "effect";

/** @hime5 node-repo.find.data-first-arity Argument count that marks a call of a dual function as data first. */
const DATA_FIRST_ARITY = 2;

const found = Option.liftThrowable(findPackageJSON);

export const findPackageJson: {
  (base: string | URL): (specifier: string) => Option.Option<string>;
  (specifier: string, base: string | URL): Option.Option<string>;
} = Fn.dual(DATA_FIRST_ARITY, (specifier: string, base: string | URL): Option.Option<string> =>
  Option.flatMap(found(specifier, base), Option.fromNullishOr),
);

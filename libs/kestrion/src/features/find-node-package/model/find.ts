import { findPackageJSON } from "node:module";

import { Function as Fn, Option } from "effect";

const DATA_FIRST_ARITY = 2;

const found = Option.liftThrowable(findPackageJSON);

export const findPackageJson: {
  (base: string | URL): (specifier: string) => Option.Option<string>;
  (specifier: string, base: string | URL): Option.Option<string>;
} = Fn.dual(DATA_FIRST_ARITY, (specifier: string, base: string | URL): Option.Option<string> =>
  Option.flatMap(found(specifier, base), Option.fromNullishOr),
);

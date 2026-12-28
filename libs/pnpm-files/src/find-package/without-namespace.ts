import { afterPrefix } from "@r_masseater/quinvaro";
import { Array as Arr, Option, pipe } from "effect";

/** @hime5 pnpm-files.without-namespace.prefixes */
const PREFIXES = [
  { namespaced: "\\\\?\\UNC\\", plain: String.raw`\\` },
  { namespaced: "\\\\?\\", plain: "" },
];

/** @internal */
export const withoutNamespace = (path: string): string =>
  pipe(
    PREFIXES,
    Arr.map(({ namespaced, plain }) =>
      Option.map(afterPrefix(namespaced)(path), (rest) => `${plain}${rest}`),
    ),
    Option.firstSomeOf,
    Option.getOrElse(() => path),
  );

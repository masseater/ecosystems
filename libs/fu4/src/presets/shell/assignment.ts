import { Array as Arr, Option, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf } from "#/presets/syntax/index.ts";

/** Variable an assignment writes to and whether it writes a single array element. */
export interface Target {
  readonly name: string;
  readonly subscript: boolean;
}

/** Tells whether an assignment adds to the existing value with the += operator. */
export const isAppending = (node: SyntaxNode): boolean =>
  pipe(
    node.children,
    Arr.some((child) => !child.named && child.type === "+="),
  );

/** Variable an assignment writes to, looking through an array subscript. */
export const targetOf = (node: SyntaxNode): Option.Option<Target> =>
  pipe(
    fieldOf("name")(node),
    Option.flatMap((name) => {
      if (name.type === "subscript") {
        return pipe(
          fieldOf("name")(name),
          Option.map((found): Target => ({ name: found.text, subscript: true })),
        );
      }
      return Option.some({ name: name.text, subscript: false });
    }),
  );

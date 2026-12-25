import { Option, Predicate, pipe } from "effect";

import type { RuleContext } from "#/check-agent-documents/y8-types.ts";

/** @internal */
export const fieldOf = (context: RuleContext, key: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(context.frontmatter),
    Option.flatMap((frontmatter) => Option.fromNullishOr(frontmatter[key])),
    Option.filter(Predicate.isString),
  );

import { Array as Arr, Effect, Option, pipe } from "effect";

import type { AuditContext } from "#/presets/audit-workflows/audit.ts";
import { longestTag } from "#/presets/audit-workflows/github-refs.ts";
import type { GitHubClient } from "#/presets/audit-workflows/github.ts";
import { COMMIT, usesRef } from "#/presets/audit-workflows/uses.ts";

import { isModernTag } from "./artipacked-steps.ts";
import type { Checkout } from "./artipacked-steps.ts";

/**
 * Lets all checkout tag lookups run at once.
 * @hime5 fu4.artipacked-online.unbounded-concurrency
 */
const UNBOUNDED = { concurrency: "unbounded" } as const;

/** Tells whether a checkout is pinned to a commit whose version is still unknown. */
const isUnresolved = (checkout: Checkout): boolean =>
  Option.isNone(checkout.modern) && COMMIT.test(checkout.uses.gitRef);

/** Looks up the tag of a commit-pinned checkout to learn whether it is a modern version. */
const resolved =
  (client: GitHubClient) =>
  (checkout: Checkout): Effect.Effect<Checkout> => {
    if (!isUnresolved(checkout)) {
      return Effect.succeed(checkout);
    }
    return longestTag(client)(usesRef(checkout.uses))(checkout.uses.gitRef).pipe(
      Effect.map((tag): Checkout => ({
        step: checkout.step,
        uses: checkout.uses,
        persona: checkout.persona,
        modern: pipe(
          tag,
          Option.flatMap((found) => isModernTag(found.name)),
        ),
      })),
      Effect.orElseSucceed(() => checkout),
    );
  };

/**
 * Resolves the versions of commit-pinned checkouts through GitHub, when any need it and a client is
 * available.
 */
export const resolving =
  (context: AuditContext) =>
  (checkouts: readonly Checkout[]): Option.Option<Effect.Effect<readonly Checkout[]>> => {
    if (!pipe(checkouts, Arr.some(isUnresolved))) {
      return Option.none();
    }
    return pipe(
      context.github,
      Option.map((client) => Effect.forEach(checkouts, resolved(client), UNBOUNDED)),
    );
  };

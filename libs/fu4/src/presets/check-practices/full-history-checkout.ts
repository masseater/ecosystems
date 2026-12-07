import { Option, Record as Rec, pipe } from "effect";

import { actionOf, NOOP, workflowRule } from "#/presets/check-workflows/index.ts";
import type { Visitor } from "#/presets/check-workflows/index.ts";

/**
 * Checkout input that sets how many commits are fetched.
 * @hime5 fu4.full-history-checkout.depth
 */
const DEPTH = "fetch-depth";

/**
 * Fetch depth that downloads every commit.
 * @hime5 fu4.full-history-checkout.whole-history
 */
const WHOLE_HISTORY = "0";

/**
 * Rule against checking out the whole history, which grows the download on every run.
 * @internal
 * @hime5 fu4.full-history-checkout.rule
 */
export const fullHistoryCheckout = workflowRule({
  description:
    "Reports fetch-depth: 0, because the whole history is downloaded on every run and grows with the repository",
  docs: "https://github.com/actions/checkout#fetch-all-history-for-all-tags-and-branches",
  visitor: (fail): Visitor => ({
    ...NOOP,
    step: (step): void => {
      const depths = pipe(
        actionOf(step),
        Option.flatMap(({ inputs }) => Option.fromNullishOr(inputs)),
        Option.flatMap(Rec.get(DEPTH)),
        Option.filter((input) => input.value.value === WHOLE_HISTORY),
        Option.toArray,
      );
      for (const input of depths) {
        fail(
          input.name,
          "fetches the whole history with `fetch-depth: 0`. The download grows with the repository on every run. Fetch only the commits the job reads.",
        );
      }
    },
  }),
});

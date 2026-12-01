import { Option, Record as Rec, pipe } from "effect";

import { actionOf } from "#/app/presets/features/check-workflows/lib/step.ts";
import { NOOP, workflowRule } from "#/app/presets/features/check-workflows/lib/workflow-rule.ts";
import type { Visitor } from "#/app/presets/features/check-workflows/lib/workflow-rule.ts";

const DEPTH = "fetch-depth";
const WHOLE_HISTORY = "0";

/** @internal */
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

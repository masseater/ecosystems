import { NOOP, actionOf, workflowRule } from "@r_masseater/fu4/rules";
import type { Visitor } from "@r_masseater/fu4/rules";
import { Option, pipe } from "effect";

/**
 * Matches a step that uses the release-please action.
 * @hime5 msch.release-please.action
 */
const RELEASE_PLEASE = /^googleapis\/release-please-action(?:@|$)/u;

/**
 * Explains that releases are manual and points to the publish workflow instead of release-please.
 * @hime5 msch.guard-release-please.message
 */
const MESSAGE =
  "releases with release-please. Releases are manual: bump the version in a PR, then run the publish workflow, which runs `msch publish` for the workspace.";

/**
 * Workflow rule that reports the release-please action, since releases are bumped by hand and
 * published through msch.
 * @internal
 * @hime5 msch.guard-release-please.rule
 */
export const releasePlease = workflowRule({
  description: "Reports the release-please action, because releases here are manual",
  visitor: (fail): Visitor => ({
    ...NOOP,
    step: (step): void => {
      const uses = pipe(
        actionOf(step),
        Option.flatMap(({ uses: text }) => Option.fromNullishOr(text)),
        Option.filter(({ value }) => RELEASE_PLEASE.test(value)),
        Option.toArray,
      );
      for (const found of uses) {
        fail(found, MESSAGE);
      }
    },
  }),
});

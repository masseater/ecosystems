import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import { usageOf } from "#/presets/audit-workflows/coordinate.ts";
import type { NormalJob, WorkflowInput } from "#/presets/audit-workflows/input-model.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { hasEvent } from "#/presets/audit-workflows/workflow.ts";
import { valueAt } from "#/presets/yaml/index.ts";

import type { ReleaseTrigger, Scenario } from "./cache-poisoning-control.ts";
import { PUBLISHERS } from "./cache-poisoning-coordinates.ts";

/**
 * Push filter keys that limit a workflow to tag pushes.
 * @hime5 fu4.cache-poisoning-scenario.tag-keys
 */
const TAG_KEYS = ["tags", "tags-ignore"];

/** Reads the body of a workflow's push trigger when it has filters. */
const pushBody = (workflow: WorkflowInput): Option.Option<YamlNode> =>
  pipe(
    Option.fromNullishOr(workflow.model.on.events.get("push")),
    Option.flatMap((push) => {
      if (push.type === "body") {
        return Option.some(push.node);
      }
      return Option.none();
    }),
  );

/** Tells whether a YAML mapping has a value under a key. */
const hasKey =
  (node: YamlNode) =>
  (key: string): boolean =>
    Option.isSome(valueAt(key)(node));

/** Tells whether a push trigger filters on tags, which marks a release workflow. */
const hasTagFilter = (node: YamlNode): boolean => pipe(TAG_KEYS, Arr.some(hasKey(node)));

/** Tells whether a branch name mentions a release. */
const isReleaseBranch = (branch: YamlNode): boolean =>
  pipe(Str.toLowerCase(branch.value), Str.includes("release"));

/** Tells whether a push trigger's branch list includes a release branch. */
const hasReleaseBranch = (branches: YamlNode): boolean =>
  pipe(branches.children, Arr.some(isReleaseBranch));

/**
 * Each kind of release trigger paired with the test that finds it in a workflow.
 * @hime5 fu4.cache-poisoning-scenario.release-checks
 */
const RELEASE_CHECKS: readonly (readonly [ReleaseTrigger, (workflow: WorkflowInput) => boolean])[] =
  [
    ["tag-push", (workflow): boolean => pipe(pushBody(workflow), Option.exists(hasTagFilter))],
    [
      "release-branch-push",
      (workflow): boolean =>
        pipe(
          pushBody(workflow),
          Option.flatMap(valueAt("branches")),
          Option.exists(hasReleaseBranch),
        ),
    ],
    ["release-event", (workflow): boolean => hasEvent(workflow)("release")],
  ];

/** Lists the release triggers a workflow starts on. */
const releaseTriggers = (workflow: WorkflowInput): readonly ReleaseTrigger[] =>
  pipe(
    RELEASE_CHECKS,
    Arr.filter(([, check]) => check(workflow)),
    Arr.map(([trigger]) => trigger),
  );

/** Tells whether a step uses an action known to publish artifacts. */
const isPublisher = (step: StepView): boolean =>
  pipe(
    PUBLISHERS,
    Arr.some((publisher) => Option.isSome(usageOf(publisher)(step))),
  );

/**
 * Finds why a job counts as a release for cache poisoning: its release triggers, or else its first
 * publishing step.
 */
export const scenarioOf =
  (job: NormalJob) =>
  (steps: readonly StepView[]): Option.Option<Scenario> => {
    const triggers = releaseTriggers(job.workflow);
    if (Arr.isReadonlyArrayNonEmpty(triggers)) {
      return Option.some({ type: "triggers", triggers });
    }
    return pipe(
      steps,
      Arr.findFirst(isPublisher),
      Option.map((publisher) => ({ type: "action", publisher })),
    );
  };

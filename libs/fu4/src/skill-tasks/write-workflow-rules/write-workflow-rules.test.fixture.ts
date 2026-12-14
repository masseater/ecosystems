/** @hime5 fu4.test.skill-rule.config */
export const CONFIG = `import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

import { ci } from "./rules.ts";

const fu4: Fu4Config = {
  extends: [recommended()],
  plugins: { ci },
  rules: { "ci/job-timeout": "error", "ci/action-description": "error" },
  settings: { zizmor: { online: false } },
};

export default defineConfig({ fu4 });
`;

/** @hime5 fu4.test.skill-rule.expected-rules */
export const EXPECTED_RULES = `import { defineRule, definePlugin } from "@r_masseater/fu4";
import { NOOP, valueAt, workflowRule } from "@r_masseater/fu4/rules";
import type { Visitor } from "@r_masseater/fu4/rules";
import { Option, pipe } from "effect";

const jobTimeout = workflowRule({
  description: "Reports jobs without timeout-minutes",
  visitor: (fail): Visitor => ({
    ...NOOP,
    jobPre: (job): void => {
      if (Option.isNone(Option.fromNullishOr(job.timeoutMinutes))) {
        fail(job.id, "the job does not set timeout-minutes");
      }
    },
  }),
});

const actionDescription = defineRule({
  meta: { description: "Reports action.yml files without a description", kinds: ["action"] },
  check: (context) => {
    const described = pipe(
      Option.fromNullishOr(context.source.yaml),
      Option.flatMap(valueAt("description")),
      Option.isSome,
    );
    if (!described) {
      context.report({ message: "the action has no description", line: 1, column: 1 });
    }
  },
});

export const ci = definePlugin({
  rules: { "job-timeout": jobTimeout, "action-description": actionDescription },
});
`;

/** @hime5 fu4.test.skill-rule.mistake-rules */
export const MISTAKE_RULES = `import { defineRule, definePlugin } from "@r_masseater/fu4";
import { NOOP, valueAt, workflowRule } from "@r_masseater/fu4/rules";
import type { Visitor } from "@r_masseater/fu4/rules";
import { Option, pipe } from "effect";

const jobTimeout = workflowRule({
  description: "Reports jobs without timeout-minutes",
  visitor: (fail): Visitor => ({
    ...NOOP,
    jobPre: (job): void => {
      if (Option.isNone(Option.fromNullishOr(job.timeoutMinutes))) {
        fail(job.id, "the job does not set timeout-minutes");
      }
    },
  }),
});

const actionDescription = defineRule({
  meta: { description: "Reports action.yml files without a description" },
  check: (context) => {
    const described = pipe(
      Option.fromNullishOr(context.source.yaml),
      Option.flatMap(valueAt("description")),
      Option.isSome,
    );
    if (!described) {
      context.report({ message: "the action has no description", line: 1, column: 1 });
    }
  },
});

export const ci = definePlugin({
  rules: { "job-timeout": jobTimeout, "action-description": actionDescription },
});
`;

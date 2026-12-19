---
name: write-workflow-rules
description: Use when a team needs a GitHub Actions check of its own that actionlint and zizmor do not have, run by @r_masseater/fu4 next to its official rules - for example every job must set timeout-minutes, every action.yml must have a description, a run script must not pipe curl into a shell, or a setting must stay within the team's policy - and when such a rule has to be grouped in a plugin, turned on, given options, shared as a config or tested. Also use when a custom fu4 rule never reports, never runs on action.yml, Dependabot or pre-commit files, or stops the whole lint with "fu4 rule ... failed on ...". For setting up fu4 and tuning its official rules, use lint-github-workflows.
---

# write-workflow-rules

A fu4 rule is a plain object with `meta` and `check`, grouped in a plugin. A plugin does nothing until a config registers it under `plugins` and turns each of its rules on under `rules` as `<plugin>/<rule>`.

## 前提

- <skill:@r_masseater/fu4#lint-github-workflows>
- [config/types.ts](../../src/config/types.ts)
- [rule/define.ts](../../src/rule/define.ts)
- [rule/resolve.ts](../../src/rule/resolve.ts)
- [run-rules/run.ts](../../src/run-rules/run.ts)
- [rules.ts](../../src/rules.ts)
- [check-workflows/workflow-rule.ts](../../src/presets/check-workflows/workflow-rule.ts)
- [workflow/job-types.ts](../../src/presets/workflow/job-types.ts)
- [check-practices](../../src/presets/check-practices/index.ts), the official rules written the same way
- [lint.test.ts](../../src/lint.test.ts)

## Setup

Write the plugin in its own module. `defineRule` and `definePlugin` come from `@r_masseater/fu4`; the workflow model and its helpers (`workflowRule`, `NOOP`, `actionOf`, `runOf`, `valueAt`, `pairsOf`, `keysOf` and the `Job`, `Step`, `Workflow` types) come from `@r_masseater/fu4/rules`.

```ts
// rules.ts
import { defineRule, definePlugin } from "@r_masseater/fu4";
import { NOOP, valueAt, workflowRule } from "@r_masseater/fu4/rules";
import type { Visitor } from "@r_masseater/fu4/rules";
import { Option, pipe } from "effect";

const jobTimeout = workflowRule({
  description: "Reports jobs without timeout-minutes",
  visitor: (fail): Visitor => ({
    ...NOOP,
    jobPre: (job): void => {
      if (Option.isNone(Option.fromNullishOr(job.timeoutMinutes))) {
        fail(job.id, `job "${job.id.value}" does not set timeout-minutes`);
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
```

Register it and turn its rules on in the `fu4` section, next to the official rules:

```ts
import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
// vite.config.ts
import { defineConfig } from "vite-plus";

import { ci } from "./rules.ts";

const fu4: Fu4Config = {
  extends: [recommended()],
  plugins: { ci },
  rules: { "ci/job-timeout": "error", "ci/action-description": "error" },
};

export default defineConfig({ fu4 });
```

`vp exec fu4` then prints `.github/workflows/ci.yml:10:3: job "test" does not set timeout-minutes [ci/job-timeout]`.

## Core Patterns

### Check workflows through the parsed model

`workflowRule({ description, docs, visitor })` parses the workflow once and calls the visitor in order: `workflowPre(workflow)`, then for each job `jobPre(job)`, `step(step)` for each of its steps and `jobPost(job)`, then `workflowPost(workflow)`. Spread `NOOP` and override only the callbacks you need. Every value of the model (`job.id`, `step.name`, `workflow.concurrency.cancelInProgress`, ...) carries its `line` and `column`, so pass it straight to `fail(position, message)`. A workflow that does not parse is not visited; `actionlint/syntax-check` already reports it. Read the fields in [job-types.ts](../../src/presets/workflow/job-types.ts).

### Check action.yml, Dependabot and pre-commit files

`defineRule` runs only on the kinds in `meta.kinds`: `"workflow"`, `"action"`, `"dependabot"` and `"pre-commit"`. Without `kinds` a rule runs on workflows only. `context.kind` tells which one is being checked. `context.source.yaml` is the root `YamlNode` (a mapping for a normal file), or `undefined` when the file does not parse; walk it with `valueAt(key)`, `pairsOf` and `keysOf`. Lines and columns of `YamlNode` and of the reports are 1-based.

### Look inside run scripts

`runOf(step)` and `actionOf(step)` return the step's `run` or `uses` part as an `Option`. `context.parseScript("bash" | "powershell", text)` returns a `Source` whose `syntax` is the tree-sitter tree of the script (`type`, `text`, `namedChildren`, ...).

```ts
import type { SyntaxNode } from "@r_masseater/fu4";
import { NOOP, runOf, workflowRule } from "@r_masseater/fu4/rules";
import { Option } from "effect";

const pipesCurl = (node: SyntaxNode): boolean =>
  (node.type === "pipeline" &&
    node.namedChildren.some((part) => part.text.startsWith("curl")) &&
    node.namedChildren.some((part) => /^(?:ba)?sh\b/u.test(part.text))) ||
  node.namedChildren.some(pipesCurl);

export const noCurlPipe = workflowRule({
  description: "Reports run scripts that pipe curl into a shell",
  visitor: (fail, context) => ({
    ...NOOP,
    step: (step): void => {
      for (const exec of Option.toArray(runOf(step))) {
        const script =
          exec.run === undefined ? undefined : context.parseScript("bash", exec.run.value);
        if (exec.run !== undefined && script?.syntax !== undefined && pipesCurl(script.syntax)) {
          fail(exec.run, "pipes curl into a shell");
        }
      }
    },
  }),
});
```

The report lands on the `run:` value. A node's position inside the script is relative to the script text (`script.positionOf(node.start)`), not to the workflow file.

### Take options and settings

A rule entry `["error", { max: 30 }]` reaches the rule as `context.options` (`{}` when none). `context.settings` is the whole merged `settings` record of the config; read your plugin's own key, such as `context.settings["ci"]`. `context.project.read(path)` and `context.project.exists(path)` read other files of the repository from its root.

### Share the plugin as a config

To let other repositories turn everything on at once, export a function that returns a config, as `recommended()` does, and let them put it in `extends`:

```ts
import type { Fu4Config } from "@r_masseater/fu4";

import { ci } from "./rules.ts";

export const ciRules = (): Fu4Config => ({
  plugins: { ci },
  rules: { "ci/job-timeout": "error", "ci/action-description": "error" },
});
```

### Test a rule

`lintText` runs a config on one text and returns the diagnostics as an Effect; `kind` sets the input kind when the path does not imply it (the default is a workflow).

```ts
import { lintText } from "@r_masseater/fu4";
import { Effect } from "effect";
import { expect, test } from "vitest";

import { ci } from "./rules.ts";

test("reports a job without timeout-minutes", async () => {
  const found = await Effect.runPromise(
    lintText({
      root: process.cwd(),
      path: ".github/workflows/ci.yml",
      text: "on: push\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n",
      config: { plugins: { ci }, rules: { "ci/job-timeout": "error" } },
    }),
  );
  expect(found.map(({ rule, line, column }) => `${rule}:${line}:${column}`)).toStrictEqual([
    "ci/job-timeout:3:3",
  ]);
});
```

## Common Mistakes

### HIGH: leaving out `kinds` for a rule on action.yml

A rule without `meta.kinds` runs on workflows only, so a rule meant for `action.yml` reports nothing there and, if it does not check `context.kind`, reports on every workflow instead. Set `kinds: ["action"]` (or the kinds it handles). Source: `appliesTo` in [run.ts](../../src/run-rules/run.ts).

### HIGH: registering the plugin without turning its rules on

`plugins: { ci }` alone runs nothing: unlike `recommended()`, a plugin turns no rule on. Each rule needs `"ci/<rule>": "error"` (or `"warn"`) in `rules`, spelled with the plugin's key in `plugins`. A misspelled id is dropped silently. Source: `activeRules` in [resolve.ts](../../src/rule/resolve.ts).

### HIGH: throwing from `check`

An exception or a failed Effect in `check` stops the whole lint with `fu4 rule <plugin>/<rule> failed on <path>`, and no file gets any finding. Treat `context.source.yaml === undefined`, a missing key or an unexpected shape as "nothing to report", and use `context.report` for findings. Source: `runRule` in [run.ts](../../src/run-rules/run.ts) and the `crashes` test in [lint.test.ts](../../src/lint.test.ts).

### MEDIUM: importing the workflow helpers from the package root

`workflowRule`, `NOOP`, `runOf`, `actionOf`, `valueAt`, `pairsOf` and `keysOf` are exported by `@r_masseater/fu4/rules`, not by `@r_masseater/fu4`; from the root they are `undefined` and loading the config fails with `workflowRule is not a function`. Source: [index.ts](../../src/index.ts) and [rules.ts](../../src/rules.ts).

## Completion

Run `vp exec fu4` on a file that breaks each rule and on one that does not. Each rule must report on the first at the expected `line:column` with its `<plugin>/<rule>` id, report nothing on the second, and the findings of the official rules must still appear. If a rule reports nothing anywhere, check its id in `rules` and its `kinds` before its logic.

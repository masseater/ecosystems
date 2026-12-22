---
name: write-actions-steps
description: Use when a GitHub Actions step written in TypeScript with Effect must hand values to later steps or jobs, as step outputs or environment variables, including texts of several lines such as JSON or release notes, or must keep a secret out of the log. Covers writeOutputs, setEnv and mask from @r_masseater/node-repo/actions. Failures and findings become annotations through start and reportFindings, which the start-command skill covers.
---

# write-actions-steps

A step is a TypeScript file that the workflow runs with `node`. Start it with `start` from `@r_masseater/node-repo/command`, which also turns a failure into an annotation, and hand values on with `writeOutputs` and `setEnv`.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node-shared
```

```ts
import { writeOutputs } from "@r_masseater/node-repo/actions";
import { run } from "@r_masseater/node-repo/process";
import { Effect } from "effect";

export const changed = run("git", ["diff", "--name-only", "HEAD~1"]).pipe(
  Effect.flatMap((files) => writeOutputs({ files })),
);
```

```yaml
- id: changed
  run: node .github/steps/changed.ts
- run: echo "$FILES"
  env:
    FILES: ${{ steps.changed.outputs.files }}
```

## Core Patterns

### Hand values on

| Function               | Who sees the value                                           |
| ---------------------- | ------------------------------------------------------------ |
| `writeOutputs(record)` | Steps and jobs that name it: `steps.<id>.outputs.<name>`     |
| `setEnv(record)`       | Every later step of the same job, as an environment variable |

Values are strings of any number of lines. Encode anything else first, for example as JSON.

### Hide a secret

`mask(value)` replaces the value with `***` in everything the job prints after it. Call it as soon as the step has the secret.

## Common Mistakes

### HIGH: Setting process.env for a later step

`process.env.TARGET = "main"` ends with the process of the step, so later steps never see it. Use `setEnv({ TARGET: "main" })`.

### MEDIUM: Putting an output into the script of a step

`run: echo "${{ steps.changed.outputs.files }}"` pastes the value into the shell script, and a file name with quotes runs as code. Pass it through `env`, as above.

## Completion

- With `GITHUB_OUTPUT` set to an empty file, a local run of the step writes the outputs into it.
- Without that variable the step fails and names it.

## 出典

- [the functions](../../src/actions/commands.ts) and [their tests, with the check of this skill](../../src/actions/commands.test.ts)
- [the task check](../../tests/skills/write-actions-steps/task.md)

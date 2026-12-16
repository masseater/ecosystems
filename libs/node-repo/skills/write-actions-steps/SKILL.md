---
name: write-actions-steps
description: Use when a GitHub Actions step or workflow script is written in TypeScript with Effect and must call the GitHub REST API of the repository the workflow runs in (read a pull request, post a comment, update an issue), set step outputs or environment variables for later steps, mask a secret, emit warning or error annotations, fail the step with a message, or hash files for a cache key. Covers getJson, postJson, post, patch, writeOutputs, setEnv, mask, warn, fail and sha256Of from @r_masseater/node-repo/github-workflow.
---

# write-actions-steps

A step is a TypeScript file that the workflow runs with `node`. `github-workflow` reads the repository and the token from the step's environment, calls the REST API below `repos/<owner>/<repo>/`, and writes the workflow command files and annotations that Actions reads.

## 前提

- <skill:@r_masseater/node-repo#run-effect-main>: the step file ends with `runMain`, which provides the HTTP client these helpers require and turns a failure into one line and exit code 1.

## Setup

```sh
vp add @r_masseater/node-repo effect @effect/platform-node
```

```ts
import { getJson, writeOutputs } from "@r_masseater/node-repo/github-workflow";
import { runMain } from "@r_masseater/node-repo/node-main";
import { Config, Effect, Schema } from "effect";

const PullRequest = Schema.Struct({ title: Schema.String, draft: Schema.Boolean });

const pullRequestStep = Effect.gen(function* pullRequestStep() {
  const number = yield* Config.String("PR_NUMBER");
  const pull = yield* getJson(PullRequest)(`pulls/${number}`);
  yield* writeOutputs({ title: pull.title, draft: String(pull.draft) });
});

runMain("pull-request")(pullRequestStep);
```

```yaml
- id: pull
  run: node .github/steps/pull-request.ts
  env:
    GH_TOKEN: ${{ github.token }}
    PR_NUMBER: ${{ github.event.pull_request.number }}
- run: echo "${{ steps.pull.outputs.title }}"
```

The step requests `https://api.github.com/repos/<owner>/<repo>/pulls/<number>` with the token as a bearer token and appends `title=...` and `draft=...` to `$GITHUB_OUTPUT`.

## Core Patterns

### Give the step its token

The token comes from `GH_TOKEN`, or from `GITHUB_TOKEN` when `GH_TOKEN` is unset, and the repository from `GITHUB_REPOSITORY`, which Actions sets. Actions does not put the token into the environment by itself: pass it in the step's `env`, and give the job the `permissions` the calls need, such as `pull-requests: write` for a comment on a pull request. A missing variable fails the step with a `ConfigError` naming it.

### Call the API of the workflow's repository

Every path is relative to `https://api.github.com/repos/<GITHUB_REPOSITORY>/`.

```ts
import { patch, post, postJson } from "@r_masseater/node-repo/github-workflow";
import { Effect, Schema } from "effect";

const Comment = Schema.Struct({ id: Schema.Number, html_url: Schema.String });

export const report = Effect.gen(function* report() {
  const comment = yield* postJson(Comment)({
    path: "issues/7/comments",
    body: { body: "Checked." },
  });
  yield* post({ path: "issues/7/labels", body: { labels: ["checked"] } });
  yield* patch({ path: "issues/7", body: { state: "closed" } });
  return comment.html_url;
});
```

- `getJson(schema)(path)` and `postJson(schema)({ path, body })` decode the response with the schema; list only the fields the step reads.
- `post` and `patch` send a JSON body and ignore the response.
- A response outside 2xx fails with an `HttpClientError`; a body of the wrong shape fails with a `SchemaError`.

For another repository or an endpoint outside `repos/`, such as `/user`, use `HttpClient` from `effect/http` directly.

### Pass values to later steps

`writeOutputs(record)` appends `name=value` lines to the file in `GITHUB_OUTPUT`, and `setEnv(record)` to the file in `GITHUB_ENV`. Values must be single-line strings: they are written as `name=value`, so a newline in a value corrupts the file. Encode a list or a multi-line text first, for example as JSON.

### Annotate and fail

```ts
import { fail, mask, warn } from "@r_masseater/node-repo/github-workflow";
import { Effect } from "effect";

export const checkToken = (token: string, expired: boolean) =>
  Effect.gen(function* checkToken() {
    yield* mask(token);
    if (expired) {
      yield* warn("the token expires today");
      return yield* fail("the token has expired");
    }
  });
```

`mask` prints `::add-mask::`, `warn` prints `::warning::`, and `fail` prints `::error::` and fails with `WorkflowFailed`, which `runMain` reports as `<name>: the token has expired` with exit code 1. Mask a secret before anything can print it.

### Run commands and hash files

The subpath also exports `succeeds`, `mustSucceed`, `outputOf`, `finished` and `CommandFailed`; read <skill:@r_masseater/node-repo#run-commands> before running a command from a step. `sha256Of(parts)`, re-exported from `@r_masseater/quinvaro/encoding`, returns the hex SHA-256 of a string, a `Uint8Array` or a list of them, for example the bytes of a lockfile for a cache key.

## Common Mistakes

### HIGH: Repeating the repository in the path

```ts
import { getJson } from "@r_masseater/node-repo/github-workflow";
import { Schema } from "effect";

const PullRequest = Schema.Struct({ title: Schema.String });

export const wrong = getJson(PullRequest)("repos/octo/app/pulls/7");
```

The helpers already prefix `repos/<GITHUB_REPOSITORY>/`, so this requests `/repos/octo/app/repos/octo/app/pulls/7` and fails with 404. Pass `pulls/7`.

### HIGH: Writing a multi-line value with writeOutputs

A newline inside a value ends the `name=value` line, so the output holds only the first line and the rest is read as something else. Keep each value on one line.

### MEDIUM: Expecting GITHUB_TOKEN to be set without passing it

Without `env: GH_TOKEN: ${{ github.token }}` the step fails before the request with a `ConfigError`.

## Completion

- Run the step locally with `GITHUB_REPOSITORY`, `GH_TOKEN`, `GITHUB_OUTPUT=/tmp/out` and its own variables set: it exits with 0 and `/tmp/out` holds one `name=value` line per output.
- Keep the step in a module and the `runMain` call in the entry file, so that a test can import the step without running it.
- In a test, provide a fake `HttpClient.HttpClient` built with `HttpClient.make` and assert the requested URL and the `authorization` header.
- On 404, check the path for a repeated `repos/...` prefix and the job's `permissions`.

## 出典

- [the API helpers](../../src/github/github.ts)
- [the workflow commands](../../src/workflow.ts) and [their tests](../../src/workflow.test.ts)
- [sha256Of](../../../quinvaro/src/encoding/encoding.ts)
- [the github-workflow entry](../../src/github-workflow.ts)
- [the task check](../../tests/skills/write-actions-steps/task.md)

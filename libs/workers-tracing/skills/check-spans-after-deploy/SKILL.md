---
name: check-spans-after-deploy
description: Use when CI or a person must confirm, after a Cloudflare Worker is deployed, that its traces still reach Workers Observability, with the workers-traces command of @r_masseater/workers-tracing. Covers sending a marked request to the deployed Worker, naming the spans that must appear, waiting for spans that arrive late, the API token and account the command reads, and what a missing-span or denied-token failure means. Not for adding spans to the Worker's code.
---

# check-spans-after-deploy

`workers-traces` reads the spans a Worker recorded through the Workers Observability API and exits with a failure when a span named with `--expect` is not there. The reliable post-deploy check sends its own request with `--request`, names the spans that request must produce, and gives Cloudflare time to make them readable with `--wait`.

## 出典

- [workers-traces command](https://github.com/masseater/ecosystems/blob/1d3bb83167ae97c8823d06ca779ba56b0f84759d/libs/workers-tracing/src/workers-traces-command.ts)
- [trace selection and rendering](https://github.com/masseater/ecosystems/blob/1d3bb83167ae97c8823d06ca779ba56b0f84759d/libs/workers-tracing/src/span/trace-tree.ts)
- [verification marker](https://github.com/masseater/ecosystems/blob/1d3bb83167ae97c8823d06ca779ba56b0f84759d/libs/workers-tracing/src/span/attributes.ts)
- [command tests](https://github.com/masseater/ecosystems/blob/1d3bb83167ae97c8823d06ca779ba56b0f84759d/libs/workers-tracing/src/workers-traces-command.boundary.test.ts)
- [README](https://github.com/masseater/ecosystems/blob/1d3bb83167ae97c8823d06ca779ba56b0f84759d/libs/workers-tracing/README.md)

## Setup

The command needs Node.js 26.13.1 or later and the package's peer dependencies:

```sh
vp add -D @r_masseater/workers-tracing effect @effect/platform-node-shared @effect/sql-sqlite-node @r_masseater/node-repo @r_masseater/quinvaro string-width
```

It reads two values from the environment:

| Variable                | Value                                                                       |
| ----------------------- | --------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | A Cloudflare API token with the Workers Observability Read permission       |
| `CLOUDFLARE_ACCOUNT_ID` | The account that owns the Worker; `--account <id>` overrides it on the flag |

The Worker itself must have traces turned on in Workers Observability, because the command only reads the `otel` dataset that Cloudflare fills from those traces.

## Core Patterns

### Find the span names to expect

`--expect` compares the span name exactly. Do not guess names; read them from a real trace first. Open a page of the deployed Worker, then list the recent traces of that Worker:

```sh
vp exec workers-traces --service portfolio --minutes 5
```

The output is one block per trace, the Worker name after the trace ID, and every span indented under its parent with its duration:

```text
trace 4bf92f3577b34da6a3ce929d0e0e4736 portfolio
  GET / (14 ms)
    home.load (5 ms)
```

Copy the names exactly as printed, for example `GET /` and `home.load`. Without any `--expect` the command only prints and always succeeds, so this listing run never fails a build.

### Check the deploy in CI

Run this step after the deploy step, with the two variables set from the CI secret store:

```sh
vp exec workers-traces \
  --request https://portfolio.example.com/ \
  --expect "GET /" \
  --expect home.load \
  --wait 60
```

- `--request` sends one GET to the URL with a query parameter `workers-traces.<id>=1` and the header `x-trace-verify: workers-traces.<id>`, then reads only the traces started by that request, from 30 seconds before it was sent.
- Each `--expect` adds a span name. The command fails when any of them is missing from those traces.
- `--wait 60` repeats the query every 10 seconds until every expected span is there, giving up after about 70 seconds (60, plus one last query). The request is sent only once.

The step passes with exit code 0 and prints the trace. When a span never appears, it exits with 1 and prints one finding for each missing span to stdout, for example:

```text
  × workers-traces/missing-span: Missing span: home.load
    ╭─[https://portfolio.example.com/]
    ╰────

workers-traces: 検査して、指摘が 1 件
```

The file of a finding is the `--request` URL, or `--service`, or the account ID when neither is given.

### Narrow the query on a busy account

The command reads at most `--limit` events per query, 500 by default (the API allows up to 2,000). With `--request` it also searches for the marker of its request, so other requests do not push that trace out. When a query returns `--limit` events, a listing run says on stderr that not every span is shown, and a missing-span finding says that events were left out. Then add `--service <worker name>` so the queries only read that Worker's spans, or raise `--limit`.

## Common Mistakes

### Expecting spans without `--request`

```sh
vp exec workers-traces --service portfolio --expect "GET /" --wait 60
```

Without `--request` the command reads every span of the last `--minutes` (15 by default) and passes when any of them has the expected name. A span recorded before the deploy satisfies the check, so a deploy that broke tracing still passes. Send the check's own request with `--request <url>` so only the trace it starts counts.

### Leaving out `--wait`

Spans become readable some time after the request. Without `--wait` the command still retries once after 10 seconds, so the check passes on some runs and fails on others. Give `--wait` the longest delay the Worker's spans have taken, such as 60 seconds.

### Using `--service` when another Worker records an expected span

`--service` filters every query, including the queries that read the whole trace. When the request passes through a service binding and an expected span is recorded by the other Worker, that span is filtered out and reported missing. Leave `--service` out for such a trace, and raise `--limit` instead if the account is busy.

### Reading a token error as missing spans

A token without the Workers Observability Read permission makes the API answer 403, and the command stops with:

```text
The Cloudflare API token cannot read Workers Observability (Forbidden); grant it Workers Observability Read
```

Add that permission to the token the step uses; changing the flags does not help.

## Completion

The check is in place when, after a deploy, the step exits with 0 and its output shows a trace whose spans include every `--expect` name, and when the same step fails with a `workers-traces/missing-span` finding if one of the names is changed to a span the Worker does not record. If the step reports missing spans although the spans appear in the listing run, read the reference below before changing the flags.

## References

- [How `--request` selects the trace](references/request-matching.md): read when `--request` reports spans missing that a listing run without `--request` shows.

---
name: check-worker-spans
description: >
  Use when CI or a person must check that a deployed Cloudflare Worker still records the spans it
  should: the workers-traces command, its flags, the Cloudflare API token it needs, and how to make
  it wait for spans that arrive late.
---

# check-worker-spans

A deploy can lose spans without failing: a middleware is dropped, a Worker is rebound, tracing is switched off. `workers-traces` reads the spans of a deployed Worker back from Cloudflare's native `otel` dataset (`view: "events"`, `parameters.datasets: ["otel"]`) and exits with an error when one you expect is missing, so the deploy fails instead of the loss going unseen.

## Setup

```sh
vp add -D @r_masseater/workers-tracing @r_masseater/workers-otel effect @distilled.cloud/cloudflare @effect/platform-node
```

The command needs a Cloudflare API token that can read Workers Observability, in `CLOUDFLARE_API_TOKEN`. Spans are read directly from Cloudflare's native `otel` dataset without a custom sink Worker; <skill:@r_masseater/workers-otel#trace-workers> covers recording the spans and In-Isolate Tail Sampling.

## Check a deploy

```sh
workers-traces --request https://app.example.com/ --expect "GET /" --expect invite.load --wait 60
```

`--request` sends one GET with both a query marker and the `x-trace-verify` header, and looks only at the trace it starts, so other traffic cannot satisfy the check and Workers with `head_sampling_rate < 1` force-flush their verification trace. `--wait` keeps retrying until every expected span arrives, because native `otel` spans arrive a little after the request ends.

| Flag        | Default                 | Meaning                                                                   |
| ----------- | ----------------------- | ------------------------------------------------------------------------- |
| `--account` | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID                                                     |
| `--service` | all                     | Show only this Worker's spans (`$metadata.service`)                       |
| `--minutes` | `15`                    | How far back to look                                                      |
| `--limit`   | `500`                   | Most spans to read                                                        |
| `--request` | none                    | Send a marked GET (`x-trace-verify`) and look only at the trace it starts |
| `--expect`  | none                    | Span name that must be present; repeatable                                |
| `--wait`    | `0`                     | Seconds to retry until every expected span arrives                        |

## Common mistakes

- Expecting spans on the Workers Free plan. Traces are not kept there, so the check never passes.
- Using `--expect` without `--request`. Any older trace in the last `--minutes` can then satisfy it.
- Leaving `--wait` at 0 in CI. The first read often runs before the spans arrive.

This skill describes [`bin`](../../bin), [`src`](../../src) and [`README.md`](../../README.md).

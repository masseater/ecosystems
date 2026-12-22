# @r_masseater/workers-tracing

The `workers-traces` command reads the spans that Cloudflare Workers recorded back through the Workers Observability API (`otel` dataset, `view: "events"`). It prints one finding for each span you expect that is missing, in the output of `@r_masseater/vpa`, and exits with 1, so CI can check after a deploy that tracing still works.

It requires Node.js 26 or later and a Cloudflare API token that can read Workers Observability.

```sh
vp add -D @r_masseater/workers-tracing @r_masseater/workers-otel effect
workers-traces --request https://app.example.com/ --expect "GET /" --expect invite.load --wait 60
```

When `--request` is used, `workers-traces` attaches both a query marker and the `x-trace-verify` header so Workers running In-Isolate Tail Sampling with `head_sampling_rate < 1` force-flush their verification trace. The library that records the spans is `@r_masseater/workers-otel/workers-tracing`.

The package ships the agent skill `check-spans-after-deploy`, which sets up this check in CI.

## Core Concepts

- **Expected span**: a span name you give with `--expect`. A missing one is a finding.
- **Verification request**: a marked request whose trace is kept even when sampling would drop it.

## License

[MIT](LICENSE)

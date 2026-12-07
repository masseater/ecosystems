# @r_masseater/workers-tracing

The `workers-traces` command reads the spans that Cloudflare Workers recorded back through the Workers Observability API. It fails when a span you expect is missing, so CI can check after a deploy that tracing still works.

It requires Node.js 26 or later and a Cloudflare API token that can read Workers Observability.

```sh
vp add -D @r_masseater/workers-tracing @r_masseater/workers-otel effect
workers-traces --request https://app.example.com/ --expect "GET /" --expect invite.load --wait 60
```

The spans come from a sink Worker that `traceSink()` deploys. The library that records the spans, `@r_masseater/workers-otel/workers-tracing`, and the flags of this command are described in its `trace-workers` skill.

## License

[MIT](LICENSE)

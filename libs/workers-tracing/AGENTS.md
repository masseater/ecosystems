# @r_masseater/workers-tracing

This workspace holds the `workers-traces` command. It reads the spans that Cloudflare Workers recorded back through the Workers Observability API, so CI can fail a deploy whose tracing stopped working.

- The library that puts Effect, TanStack Start and Elysia spans into Workers traces is `@r_masseater/workers-otel/workers-tracing` in [masseater/ecosystems](github:masseater/ecosystems). Do not add library code here: a command needs its dependencies installed, so it stays a package of its own.
- Assume only Vite+ and Node.js 26 or later.
- When you change this package or its recommendations, also update the measurement use cases and references of the `mstyle` skill in [masseater/agent-plugins](github:masseater/agent-plugins).

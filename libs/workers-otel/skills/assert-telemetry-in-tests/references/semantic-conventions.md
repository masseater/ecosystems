# Semantic conventions

`otlp({ semconv: true })` also checks every span, log and metric the tests export against the OpenTelemetry semantic conventions with Weaver's `registry live-check`, and fails the Vitest run when a finding reaches the chosen level.

```ts
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [otlp({ semconv: { failOn: "improvement" } })],
});
```

| Option     | Default                                                                               |
| ---------- | ------------------------------------------------------------------------------------- |
| `registry` | `https://github.com/open-telemetry/semantic-conventions.git@v1.45.0[model]`           |
| `weaver`   | `weaver`, the command started; give a path when the binary is not on `PATH`           |
| `failOn`   | `violation`; `improvement` also fails on advice, `information` fails on every finding |

- Weaver must be installed where the tests run. The plugin starts it once per run as a global setup (it waits up to 120 seconds for it to listen), forwards to it everything the receiver gets, and asks for the report when the run ends.
- Findings fail the whole run, not one test, with `Telemetry does not follow the semantic conventions:` followed by one line per finding, such as `violation type_mismatch: Attribute 'http.response.status_code' has type 'string'`.
- The tests themselves still assert with `waitForSpans` and the other waits; the check only adds the conventions on top.

Source: [src/vitest-otlp.ts](../../../src/vitest-otlp.ts), [src/vitest-otlp-semconv.ts](../../../src/vitest-otlp-semconv.ts), [src/semconv/context.ts](../../../src/semconv/context.ts), [src/vitest-otlp-semconv.boundary.test.ts](../../../src/vitest-otlp-semconv.boundary.test.ts).

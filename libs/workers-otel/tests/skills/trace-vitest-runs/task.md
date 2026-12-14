# Task: send our test runs to the tracing backend

CI runs our tests with `vp run test`, a cached Vite Task task, and sets `OTEL_EXPORTER_OTLP_ENDPOINT` for the job. Make Vitest send the spans of its test files and tests whenever that variable is set, with `@r_masseater/workers-otel`, without changing local runs.

## Starting files and grading

The starting config is `LAPSE_CONFIGS.start` in [the task check](../../../src/skill-tasks-telemetry.boundary.test.ts), with the test task `vp test run`.

The check resolves each config with Vite's `resolveConfig` while the variable is set and grades three facts: Vitest's OpenTelemetry support is enabled, the `test` task still has its command, and the task passes every `OTEL_*` variable through. `LAPSE_CONFIGS.correct` passes all three; `pluginOnly` (`lapse()` without `withOtelEnv`) and `withoutTask` (`withOtelEnv` on a config with no `test` task), the mistakes the skill warns about, fail one each. To grade another attempt, add its config to `LAPSE_CONFIGS` and a case that expects all three facts to be true.

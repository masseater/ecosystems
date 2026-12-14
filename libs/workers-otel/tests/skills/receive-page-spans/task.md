# Task: keep the page's browser spans in the Worker's logs

The pages of our notes site run the OpenTelemetry web SDK with `service.name` `notes-web` and export spans as OTLP/HTTP JSON to `/otlp/v1/traces` on the same origin. The Worker that serves the site is named `notes`. Make the Worker accept those exports and write the spans to its logs, with `@r_masseater/workers-otel`.

## Starting files and grading

The starting Worker, the browser's service name and an export body are `BROWSER_SOLUTIONS.start`, `BROWSER_SERVICE` and `BROWSER_EXPORT` in [the fixture](../../../src/skill-tasks.test.fixture.ts).

[The task check](../../../src/skill-tasks-workers.boundary.test.ts) runs a solution in Miniflare, posts the export from the same origin, and grades the status and whether an `otlp.span` log line of `notes-web` with the span `documentLoad` reaches the receiver through the tail Worker. `BROWSER_SOLUTIONS.correct` answers `202` and logs it; `workerService` (`service` set to the Worker's name), the mistake the skill warns about, answers `202` and logs nothing, and the starting Worker logs nothing. To grade another attempt, add its source to `BROWSER_SOLUTIONS` and a case that expects `{ status: 202, logged: true }`.

# Task: show note requests in Workers traces

Our Cloudflare Worker serves `GET /notes/:id` with Elysia and loads the note with an Effect program that already has a span, `notes.load`. In the Workers traces we only see Cloudflare's own `fetch` span. Make each request show up as a span named after its route, with `notes.load` nested inside it, using `@r_masseater/workers-otel`.

## Starting files and grading

The starting Worker is `NOTES_SOLUTIONS.start` in [the fixture](../../../src/skill-tasks.test.fixture.ts).

[The task check](../../../src/skill-tasks-workers.boundary.test.ts) bundles a solution with the `workerd` condition, runs it in Miniflare with the streaming tail Worker of `vitest-otlp`, requests `/notes/7`, and grades two facts from the received spans: a span `GET /notes/:id` with `http.route` exists, and `notes.load` is its child. `NOTES_SOLUTIONS.correct` passes both; `runPromise` (Effect run with `Effect.runPromise`) and `plainElysia` (`Elysia` imported from `elysia`), the mistakes the skill warns about, and the starting Worker fail. To grade another attempt, add its source to `NOTES_SOLUTIONS` and a case that expects both facts to be true.

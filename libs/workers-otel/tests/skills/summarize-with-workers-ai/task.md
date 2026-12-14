# Task: summarize a note with Workers AI, traced and through the gateway

Our Worker answers `/summarize` by calling Workers AI (`ai.run(model, inputs)`). Make the call a traced part of the request with `@r_masseater/workers-otel`, and send it through the AI Gateway so the gateway's logs show which feature called it (`notes.summarize`) and the trace it belongs to. The route answers with what the AI binding received as options, so the result can be checked.

## Starting files and grading

The starting Worker, with a fake `ai` binding that echoes its options, is `SUMMARY_SOLUTIONS.start` in [the fixture](../../../src/skill-tasks.test.fixture.ts).

[The task check](../../../src/skill-tasks-workers.boundary.test.ts) runs a solution in Miniflare, requests `/summarize`, and grades two facts: the binding received gateway `default` with caller `notes.summarize`, and the gateway's `trace_id` equals the trace of the exported `chat <model>` span that carries the token usage. `SUMMARY_SOLUTIONS.correct` passes both; `ignoresOptions` (a `call` that drops the options it is given), the mistake the skill warns about, and the starting Worker fail. To grade another attempt, add its source to `SUMMARY_SOLUTIONS` and a case that expects both facts to be true.

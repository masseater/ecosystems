# Task: test that placing an order exports its span

`placeOrder(id)` in our checkout code is an Effect that must export a span `place order` with the attribute `order.id`, through Effect's OTLP layer configured from the environment. Write the check of a Vitest test that runs the code and proves the span with the right order id was exported, with the `vitest-otlp` plugin of `@r_masseater/workers-otel`. Other code in the same test file also exports spans.

## Starting files and grading

The order id is `ORDER_ID` in [the fixture](../../../src/skill-tasks.test.fixture.ts).

[The task check](../../../src/skill-tasks-telemetry.boundary.test.ts) grades a check by running it twice, each time after another span (`warm cache`) has arrived: against code that exports the attribute, where it must pass, and against code that drops it, where it must fail. `waitsForOrder` passes that; `readsFirstSpan` (reading `receivedSpans` and taking the first span), the mistake the skill warns about, fails on the correct code. To grade another attempt, add it as an `OrderCheck` and a case that expects `{ onCorrectCode: true, onBrokenCode: false }`.

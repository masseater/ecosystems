# Check the traces of a deployed Worker in CI

The Worker `portfolio` is deployed to a URL by an earlier CI step. Its home page records a root span `GET /` and a child span `home.load` in Workers Observability, and they become readable some time after the request. Write the arguments of the `workers-traces` step that follows the deploy, so that the step passes when this deploy records both spans, even when they arrive late, and fails when this deploy records neither, even though spans with the same names from the previous deploy are still in Workers Observability.

## Check

The grader is [the skill task test](../../../src/skill-tasks.boundary.test.ts). It runs the command against a local stand-in for the Cloudflare API and the Worker in two scenarios, spans that arrive only after the second query round and spans that never arrive, and requires exit code 0 in the first and a non-zero exit code and a `workers-traces/missing-span` finding on stdout in the second.

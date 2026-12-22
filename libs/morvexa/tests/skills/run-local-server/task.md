# Get the first answer from a server that is not running yet

## Task

Ask the `greeter` server for a greeting from a command that a person runs by hand. The command must show the greeting even when the server is not running yet.

## Fixture

[A server definition with its handlers](../../../src/local-server/greeter.test.worklet.ts), with an empty cache directory, so that no server is running.

## Check

[The check](../../../src/local-server/run-local-server.boundary.test.ts) runs the solution, under the describe block `skill task: run-local-server`.

- Expected: `FIRST_ANSWER_SOLUTIONS.correct` passes `whenStopped: "wait"` and gets `Option.some("hello you")`.
- The mistake the skill warns about: `FIRST_ANSWER_SOLUTIONS.skipsTheFirst` leaves `whenStopped` out, starts the server and gets `Option.none()` the first time.

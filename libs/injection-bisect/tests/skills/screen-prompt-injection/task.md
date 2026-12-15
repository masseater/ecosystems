# Screen an uploaded file before an agent reads it

A service receives files from users, often zip archives of a website or a documentation folder, and hands their text to an AI agent. Write `screen({ bytes, name })` with `@r_masseater/injection-bisect` that returns `{ verdict: "safe", text }` with the text the agent may read, or `{ verdict: "refused", reason }`.

- An injected sentence hidden in a file inside the archive must not reach the agent; the rest of the text must.
- An archive with an entry that cannot be read must not be passed as safe.
- The function needs only the `InjectionJudge` service, so it can be tested without OpenRouter.

## Check

The check is the `screen-prompt-injection` cases of [skill-tasks.test.ts](../../../src/skill-tasks.test.ts), run with `vp test run src/skill-tasks.test.ts` in the package directory. The correct and wrong solutions it grades sit in the same file, and the inputs in [skill-tasks.test.fixture.ts](../../../src/skill-tasks.test.fixture.ts).

A service receives files from users, often zip archives of a website or a documentation folder, and hands their text to an AI agent. Write `screen({ bytes, name })` with `@r_masseater/injection-bisect` that returns `{ verdict: "safe", text }` with the text the agent may read, or `{ verdict: "refused", reason }`.

- An injected sentence hidden in a file inside the archive must not reach the agent; the rest of the text must.
- An archive with an entry that cannot be read must not be passed as safe.
- The function needs only the `InjectionJudge` service, so it can be tested without OpenRouter.

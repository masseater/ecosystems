# Find the note closest to a question

## Task

Write `search.ts` exporting `closestNote(question, notes, server)`, which returns the note whose meaning is closest to the question, using local embeddings. It must work for 40 notes.

## Fixture

A fake engine module that the model server loads instead of the real model; it logs every text it receives and embeds the letters `a` and `b`. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `embed-text-locally: the closest note to a question`.

- Expected: The answer for `bbb a` among 38 filler notes, `aaaa` and `bbbb` is `bbbb`; the model received the question as `task: search result | query: bbb a` and every note with the `title: ... | text: ...` prefix.
- The mistake the skill warns about: A solution without `asQuery`/`asDocument` sends plain texts, and one with `batchSize: texts.length` is refused by the server; the check fails for both.

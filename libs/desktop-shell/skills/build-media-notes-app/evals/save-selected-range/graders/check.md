---
type: llm
focus: trace
---

[The task check](github:masseater/ecosystems/libs/desktop-shell/src/skill-tasks/build-media-notes-app/build-media-notes-app.test.ts) holds the generated bindings and the graded solutions next to its grader, because this repository's dead-code check refuses modules that only a test imports; the values the grader uses sit in [the fixture](github:masseater/ecosystems/libs/desktop-shell/src/skill-tasks/build-media-notes-app/build-media-notes-app.test.fixture.ts). The test renders each solution in an `HtmlScene` with a selected range shared by `MediaNotes`, presses 保存 and checks the command call, the `SavedRange` sent to `MediaNotes` after it succeeds, and the refusal shown with the button enabled again. The graded form takes a `fault` prop: `grade("none")` must pass; `rejected("clears-first")` (tells `MediaNotes` before the command answers) and `rejected("silent")` (hides the refusal) must fail. To grade another solution, add its component to the test and a case that renders it in `grade` or `rejected`.

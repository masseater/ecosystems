# Save the selected range

The app `sketchbook` is a media-notes app on `@r_masseater/desktop-shell`. Its Rust side has a command `save_mark` that stores a range of the opened media, and tauri-specta generated `src/bindings.ts` for it (here `bindings.ts`).

Write `src/save.ts`, exporting `SaveForm`: an Effect UI component with a 保存 button that sits under `MediaNotes`. Pressing it saves the range that the person selected on the timeline (with the M key or by dragging) for the media that is open, through `commands.saveMark`. After a successful save the screen must be ready for the next selection. When the command refuses, the person must see the command's message and be able to try again.

## Check

[The task check](../../../src/skill-tasks/build-media-notes-app/build-media-notes-app.test.ts) holds the generated bindings and the graded solutions next to its grader, because this repository's dead-code check refuses modules that only a test imports; the values the grader uses sit in [the fixture](../../../src/skill-tasks/build-media-notes-app/build-media-notes-app.test.fixture.ts). The test renders each solution in an `HtmlScene` with a selected range shared by `MediaNotes`, presses 保存 and checks the command call, the `SavedRange` sent to `MediaNotes` after it succeeds, and the refusal shown with the button enabled again. The graded form takes a `fault` prop: `grade("none")` must pass; `rejected("clears-first")` (tells `MediaNotes` before the command answers) and `rejected("silent")` (hides the refusal) must fail. To grade another solution, add its component to the test and a case that renders it in `grade` or `rejected`.

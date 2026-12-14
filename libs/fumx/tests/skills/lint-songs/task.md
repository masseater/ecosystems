# Lint a song

This project has one song, `song.fumx`. Set up the song linter in `vite.config.ts` and adjust the song.

- Use the recommended checks.
- The singer of `vox` reaches only A3 to E5.
- The keys player voices chords freely, so how the keys voices move from chord to chord must not be reported.
- The A flat in bar 2 is borrowed on purpose. It must not be reported, and the song must say why. Every other check must still see that line.
- Do not change any note.

## Check

The starting song is `start/song.fumx`. [The task check](../../../src/skill-tasks/lint-songs/lint-songs.test.ts) lints a solution's song with its config and compares the findings and the notes with [the fixture](../../../src/skill-tasks/lint-songs/lint-songs.test.fixture.ts). `correct/` passes; `wrong-line-above/`, whose `fumx-ignore` sits on the line above the note, `wrong-unnamed/`, whose `fumx-ignore` names no rule, and `start/` without a config fail. To grade a solution, run `FUMX_TASK_OUTPUT=<directory> vp test run src/skill-tasks/lint-songs/lint-songs.test.ts` in the package directory.

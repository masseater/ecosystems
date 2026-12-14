# Write a two-bar sketch

Write `song.fumx` in this directory so that it reads without errors.

- The song is called "sketch", in 3/4 at 90 bpm, two bars long.
- Every part plays the sample `piano.flac`, whose pitch is C4.
- `lead` plays the tune: E5, D5 and C5 as quarter notes in bar 1, then D5 as a half note in bar 2 and silence for the rest of that bar.
- `pad` holds the chord C4 E4 G4 as one sustained chord through both bars.
- `bass` plays C3 for all of bar 1 and G2 for all of bar 2.
- Mark each part as the tune, the chords or the bass, so that tools can tell them apart.

## Check

The starting file is `start/song.fumx`. [The task check](../../../src/skill-tasks/write-songs/write-songs.test.ts) reads a solution's `song.fumx` and compares its parts, roles, bars and meter with [the fixture](../../../src/skill-tasks/write-songs/write-songs.test.fixture.ts). `correct/song.fumx` passes; a line that does not fill its bar and the starting file fail. To grade a solution, run `FUMX_TASK_OUTPUT=<directory> vp test run src/skill-tasks/write-songs/write-songs.test.ts` in the package directory.

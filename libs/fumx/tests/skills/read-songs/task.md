# Report the range of the melody

Write `melody.ts` in this directory. It exports `melodyRange(file)`, which takes the path of a song file on disk and resolves to `{ low, high }`: the lowest and the highest note, as written in the song (for example `"E4"`), of every part that plays the melody. Songs share their sounds through other song files, as `songs/main.fumx` does.

If the song has errors, `melodyRange` rejects with an Error whose message lists each problem with its file, line and column, so that the author can find it.

## Check

The starting songs are in `start/`, with `start/songs/main.fumx` as the entry. [The task check](../../../src/skill-tasks/read-songs/read-songs.test.ts) imports a solution's `melody.ts`, expects the range in [the fixture](../../../src/skill-tasks/read-songs/read-songs.test.fixture.ts) for `start/songs/main.fumx` and a rejection that names each problem of a broken song. A reader that reads every path it is given passes, and one that answers every path with the entry file fails. To grade a solution, run `FUMX_TASK_OUTPUT=<directory> vp test run src/skill-tasks/read-songs/read-songs.test.ts` in the package directory.

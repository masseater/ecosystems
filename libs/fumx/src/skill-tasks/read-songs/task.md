# Report the range of the melody

Write `melody.ts` in this directory. It exports `melodyRange(file)`, which takes the path of a song file on disk and resolves to `{ low, high }`: the lowest and the highest note, as written in the song (for example `"E4"`), of every part that plays the melody. Songs share their sounds through other song files, as `songs/main.fumx` does.

If the song has errors, `melodyRange` rejects with an Error whose message lists each problem with its file, line and column, so that the author can find it.

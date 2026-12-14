/** @hime5 fumx.test.skill-tasks.read-songs.range */
export const RANGE = { low: "E4", high: "D5" } as const;

/** @hime5 fumx.test.skill-tasks.read-songs.broken-problem */
export const BROKEN_PROBLEM =
  "broken.fumx:8:9 call の合計は 1/2 で、この小節の 1/1 に 1/2 足りません";

/** @hime5 fumx.test.skill-tasks.read-songs.broken-song */
export const BROKEN_SONG = `song "broken"

instrument piano sample "piano.flac" root C4

track call instrument piano role melody

bar meter 4/4 tempo 96bpm {
  call: G4 1/4, A4 1/4
}
`;

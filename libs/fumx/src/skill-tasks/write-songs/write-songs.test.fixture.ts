/** @hime5 fumx.test.skill-tasks.write-songs.parts */
export const PARTS: Readonly<Record<string, readonly string[]>> = {
  lead: ["1 0q E5 1q", "1 1q D5 1q", "1 2q C5 1q", "2 0q D5 2q"],
  pad: ["1 0q C4 6q", "1 0q E4 6q", "1 0q G4 6q"],
  bass: ["1 0q C3 3q", "2 0q G2 3q"],
};

/** @hime5 fumx.test.skill-tasks.write-songs.roles */
export const ROLES: Readonly<Record<string, string>> = {
  lead: "melody",
  pad: "harmony",
  bass: "bass",
};

/** @hime5 fumx.test.skill-tasks.write-songs.unfilled-bar */
export const UNFILLED_BAR = "15:9 lead の合計は 1/2 で、この小節の 3/4 に 1/4 足りません";

/** @hime5 fumx.test.skill-tasks.write-songs.bars */
export const BARS = 2;

/** @hime5 fumx.test.skill-tasks.write-songs.meter */
export const METER = { numerator: 3, denominator: 4 } as const;

/** @hime5 fumx.test.skill-tasks.write-songs.bpm */
export const BPM = 90;

/** @hime5 fumx.test.skill-tasks.write-songs.quarters-per-whole */
export const QUARTERS_PER_WHOLE = 4;

/** @hime5 fumx.test.skill-tasks.write-songs.unfilled-song */
export const UNFILLED_SONG = `song "sketch"

instrument piano sample "piano.flac" root C4

track lead instrument piano role melody
track pad  instrument piano role harmony
track bass instrument piano role bass

bar meter 3/4 tempo 90bpm {
  lead: E5 1/4, D5 1/4, C5 1/4
  pad:  [C4 E4 G4] 3/4 tie
  bass: C3 3/4
}
bar {
  lead: D5 1/2
  pad:  [C4 E4 G4] 3/4
  bass: G2 3/4
}
`;

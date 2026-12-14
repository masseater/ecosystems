/** @hime5 fumx.test.skill-tasks.lint-songs.expected */
export const EXPECTED: readonly string[] = [
  "warn pop/part-range G5 in vox is outside A3-E5 [Move the phrase an octave, or set the range of this track]",
  "warn pop/part-range F5 in vox is outside A3-E5 [Move the phrase an octave, or set the range of this track]",
];

/** @hime5 fumx.test.skill-tasks.lint-songs.notes */
export const NOTES: readonly string[] = [
  "vox C5",
  "vox D5",
  "vox E5",
  "vox G5",
  "keys C4",
  "keys E4",
  "keys G4",
  "bass C2",
  "vox F5",
  "vox Ab4",
  "vox G4",
  "keys F3",
  "keys A3",
  "keys C4",
  "bass F2",
];

/** @hime5 fumx.test.skill-tasks.lint-songs.plugins */
export const PLUGINS: readonly string[] = ["harmony", "pop"];

/** @hime5 fumx.test.skill-tasks.lint-songs.out-of-key */
export const OUT_OF_KEY =
  "warn pop/out-of-key Ab4 in vox is outside C major and the chord under it [Move it a semitone, or ignore the line if the borrowed note is intended]";

/** @hime5 fumx.test.skill-tasks.write-lint-rules.expected */
export const EXPECTED: readonly string[] = [
  "/song.fumx:11:17 warn local/bass-ceiling",
  "/song.fumx:16:17 warn local/bass-ceiling",
];

/** @hime5 fumx.test.skill-tasks.write-lint-rules.raised */
export const RAISED: readonly string[] = ["/song.fumx:16:17 warn local/bass-ceiling"];

/** @hime5 fumx.test.skill-tasks.write-lint-rules.as-errors */
export const AS_ERRORS: readonly string[] = [
  "/song.fumx:11:17 error local/bass-ceiling",
  "/song.fumx:16:17 error local/bass-ceiling",
];

/** @hime5 fumx.test.skill-tasks.write-lint-rules.note-line */
export const NOTE_LINE = "/song.fumx:0 warn local/bass-ceiling";

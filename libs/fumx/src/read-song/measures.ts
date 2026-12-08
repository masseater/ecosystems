/** @hime5 fumx.measures.measure-by-name Units a value can carry keyed by themselves, so code names a unit rather than spelling it. */
export const MEASURE = {
  decibels: "decibels",
  percent: "percent",
  hertz: "hertz",
  time: "time",
  semitones: "semitones",
} as const;

/** @hime5 fumx.measures.measures Value kinds that carry a unit and so take part in arithmetic like plain numbers. */
export const MEASURES = [
  MEASURE.decibels,
  MEASURE.percent,
  MEASURE.hertz,
  MEASURE.time,
  MEASURE.semitones,
] as const;

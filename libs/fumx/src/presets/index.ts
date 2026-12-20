import type { LintConfig } from "#/check-songs/index.ts";
import { harmony } from "#/presets/check-harmony/index.ts";
import { pop } from "#/presets/check-pop/index.ts";
import type { PopOptions } from "#/presets/check-pop/index.ts";

export { classical, classicalPlugin } from "#/presets/check-classical/index.ts";
export { DEFAULT_RANGES, pop, popPlugin } from "#/presets/check-pop/index.ts";
export type { PopOptions, Range, Ranges } from "#/presets/check-pop/index.ts";
export {
  PROGRESSIONS,
  progressions,
  progressionsPlugin,
} from "#/presets/check-progressions/index.ts";
export type { Progression } from "#/presets/check-progressions/index.ts";
export { bach, bachPlugin, stylePluginOf } from "#/presets/check-style/index.ts";
export { styleRules, styleRulesPluginOf } from "#/presets/check-habits/index.ts";
export type { StyleRulesPreset } from "#/presets/check-habits/index.ts";
export {
  HABIT_KINDS,
  StyleRulesSchema,
  SubjectSchema,
  subjectKeyOf,
} from "#/presets/style-rules.ts";
export type { HabitKind, HabitRule, StyleRules, Subject } from "#/presets/style-rules.ts";
export { mixKeyOf } from "#/presets/mix-habit.ts";
export type { MixHabit } from "#/presets/mix-habit.ts";
export type { StyleTable, Transitions } from "#/presets/style-table.ts";
export { harmony, harmonyPlugin } from "#/presets/check-harmony/index.ts";

export const recommended = (options: PopOptions = {}): LintConfig => ({
  extends: [pop(options), harmony()],
});
export { genreFileOf, writeGenreTables, writeStyleTables } from "./build-style-table/index.ts";
export {
  BACH_TABLE,
  DEFAULT_LIMITS,
  UnreadableSong,
  habitsOf,
  mixHabitsOf,
  styleSongFromText,
} from "./find-habits/index.ts";
export type {
  Habit,
  HabitInput,
  HabitLimits,
  MixHabitFound,
  MixHabitInput,
  Place,
  SongText,
  StyleSong,
} from "./find-habits/index.ts";
export { StyleTableSchema } from "./style-table.ts";

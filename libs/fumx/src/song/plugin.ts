import { Schema } from "effect";

import { Name, Share, Ticks, kind } from "./fields.ts";

/** @hime5 fumx.measures.measure-by-name */
export const MEASURE = {
  decibels: "decibels",
  percent: "percent",
  hertz: "hertz",
  time: "time",
  semitones: "semitones",
} as const;

export const MEASURES = [
  MEASURE.decibels,
  MEASURE.percent,
  MEASURE.hertz,
  MEASURE.time,
  MEASURE.semitones,
] as const;

/** @hime5 fumx.plugin.plugin-value-schema */
const PluginValueSchema = Schema.Union([
  kind("number")({ value: Schema.Finite }),
  kind("decibels")({ value: Schema.Finite }),
  kind("share")({ value: Share }),
  kind("hertz")({ value: Schema.Finite }),
  kind("milliseconds")({ value: Schema.Finite }),
  kind("semitones")({ value: Schema.Finite }),
  kind("ticks")({ value: Ticks }),
  kind("pitch")({ midi: Schema.Int, cents: Schema.Finite }),
  kind("text")({ value: Schema.String }),
  kind("flag")({ value: Schema.Boolean }),
]);

export type PluginValue = typeof PluginValueSchema.Type;

/** @hime5 fumx.plugin.non-measure-types */
const NON_MEASURE_TYPES = ["number", "pitch", "duration", "string", "bool"] as const;

const PluginTypeSchema = Schema.Literals([...NON_MEASURE_TYPES, ...MEASURES]);

/** @hime5 fumx.plugin.plugin-param-schema */
const PluginParamSchema = Schema.Struct({
  name: Name,
  type: PluginTypeSchema,
  default: Schema.OptionFromNullOr(PluginValueSchema),
});

/** @hime5 fumx.plugin.plugin-schema */
export const PluginSchema = Schema.Struct({
  name: Name,
  module: Schema.String,
  params: Schema.Array(PluginParamSchema),
});

export type Plugin = typeof PluginSchema.Type;

/** @hime5 fumx.plugin.plugin-argument-schema */
export const PluginArgumentSchema = Schema.Struct({ name: Name, value: PluginValueSchema });

export type PluginArgument = typeof PluginArgumentSchema.Type;

/** @hime5 fumx.plugin.plugin-use-schema */
export const PluginUseSchema = kind("plugin")({
  plugin: Name,
  module: Schema.String,
  arguments: Schema.Array(PluginArgumentSchema),
});

export type PluginUse = typeof PluginUseSchema.Type;

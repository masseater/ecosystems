import { Schema } from "effect";

import { Name, Share, Ticks, kind } from "./fields.ts";

/** Typed values that a plugin parameter can take, each with its unit. */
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

/** A plugin parameter value tagged with its unit. */
export type PluginValue = typeof PluginValueSchema.Type;

/** Kinds of value a plugin declares for its parameters. */
const PluginTypeSchema = Schema.Literals([
  "number",
  "pitch",
  "duration",
  "decibels",
  "percent",
  "hertz",
  "time",
  "semitones",
  "string",
  "bool",
]);

/** A parameter a plugin declares, with its kind and optional default. */
const PluginParamSchema = Schema.Struct({
  name: Name,
  type: PluginTypeSchema,
  default: Schema.OptionFromNullOr(PluginValueSchema),
});

/** A plugin declared in a song, with the module that implements it and its parameters. */
export const PluginSchema = Schema.Struct({
  name: Name,
  module: Schema.String,
  params: Schema.Array(PluginParamSchema),
});

/** A sound plugin declared in a song and the parameters it accepts. */
export type Plugin = typeof PluginSchema.Type;

/** A value given to a named plugin parameter. */
export const PluginArgumentSchema = Schema.Struct({ name: Name, value: PluginValueSchema });

/** A value given to one plugin parameter. */
export type PluginArgument = typeof PluginArgumentSchema.Type;

/** Use of a declared plugin as a sound source, with the arguments it is given. */
export const PluginUseSchema = kind("plugin")({
  plugin: Name,
  module: Schema.String,
  arguments: Schema.Array(PluginArgumentSchema),
});

/** Use of a plugin as a sound source with its arguments. */
export type PluginUse = typeof PluginUseSchema.Type;

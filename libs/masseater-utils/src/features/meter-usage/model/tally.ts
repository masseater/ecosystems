import { Schema } from "effect";

/** How many times a process called one name that a library exports, with the kind of name it is. */
const TallyFields = Schema.Struct({
  library: Schema.String,
  version: Schema.String,
  kind: Schema.String,
  name: Schema.String,
  calls: Schema.Finite,
});

/** How many times a process called one exported name. */
export type Tally = typeof TallyFields.Type;

/** The counters one process writes to the spool. */
export const TallyList = Schema.Array(TallyFields);

/** @msch usage-meter-spool-env */
export const SPOOL_ENV = "USAGE_METER_SPOOL";

/** @msch usage-meter-metric */
export const CALLS_METRIC = "code.usage.calls";

/** @msch usage-meter-no-calls */
export const NO_CALLS = 0;

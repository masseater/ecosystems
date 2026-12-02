import { Schema } from "effect";

const TallyFields = Schema.Struct({
  library: Schema.String,
  version: Schema.String,
  kind: Schema.String,
  name: Schema.String,
  calls: Schema.Finite,
});

export type Tally = typeof TallyFields.Type;

export const TallyList = Schema.Array(TallyFields);

export const SPOOL_ENV = "USAGE_METER_SPOOL";

export const CALLS_METRIC = "code.usage.calls";

export const NO_CALLS = 0;

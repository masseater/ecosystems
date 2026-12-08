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

/** @hime5 node-repo.usage-tally.spool-env Environment variable that turns usage metering on and names where tallies go. */
export const SPOOL_ENV = "USAGE_METER_SPOOL";

/** @hime5 node-repo.usage-tally.calls-metric Metric that reports usage calls. */
export const CALLS_METRIC = "code.usage.calls";

/** @hime5 node-repo.usage-tally.no-calls Count of a rule or function that was never called. */
export const NO_CALLS = 0;

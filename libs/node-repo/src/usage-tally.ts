import { Schema } from "effect";

/** Shape of one usage tally: package, version, kind, name and calls. */
const TallyFields = Schema.Struct({
  library: Schema.String,
  version: Schema.String,
  kind: Schema.String,
  name: Schema.String,
  calls: Schema.Finite,
});

/** How many times one rule or function of a package version was called. */
export type Tally = typeof TallyFields.Type;

/** Shape of the tallies one process writes. */
export const TallyList = Schema.Array(TallyFields);

/**
 * Environment variable that turns usage metering on and names where tallies go.
 * @hime5 node-repo.usage-tally.spool-env
 */
export const SPOOL_ENV = "USAGE_METER_SPOOL";

/**
 * Metric that reports usage calls.
 * @hime5 node-repo.usage-tally.calls-metric
 */
export const CALLS_METRIC = "code.usage.calls";

/**
 * Count of a rule or function that was never called.
 * @hime5 node-repo.usage-tally.no-calls
 */
export const NO_CALLS = 0;

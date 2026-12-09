import { Schema } from "effect";

/** @hime5 node-repo.usage-tally.tally-fields */
const TallyFields = Schema.Struct({
  library: Schema.String,
  version: Schema.String,
  kind: Schema.String,
  name: Schema.String,
  calls: Schema.Finite,
});

export type Tally = typeof TallyFields.Type;

/** @hime5 node-repo.usage-tally.tally-list */
export const TallyList = Schema.Array(TallyFields);

/** @hime5 node-repo.usage-tally.spool-env */
export const SPOOL_ENV = "USAGE_METER_SPOOL";

/** @hime5 node-repo.usage-tally.calls-metric */
export const CALLS_METRIC = "code.usage.calls";

/** @hime5 node-repo.usage-tally.no-calls */
export const NO_CALLS = 0;

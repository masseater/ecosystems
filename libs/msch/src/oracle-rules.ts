import type { Plugin } from "vite-plus/lint/plugins";

import { noDisabledOracle } from "./oracle-rules/no-disabled-oracle.ts";
import { noProductionInOracleSlots } from "./oracle-rules/no-production-in-oracle-slots.ts";
import { noTautologicalCheck } from "./oracle-rules/no-tautological-check.ts";
import { noTestExportsOrImports } from "./oracle-rules/no-test-exports-or-imports.ts";
import { oracleFileOnly } from "./oracle-rules/oracle-file-only.ts";
import { probeForm } from "./oracle-rules/probe-form.ts";
import { pureOracleSlots } from "./oracle-rules/pure-oracle-slots.ts";
import { replayableSeed } from "./oracle-rules/replayable-seed.ts";
import { requireBoundaryWitness } from "./oracle-rules/require-boundary-witness.ts";

/** @hime5 msch.oracle-rules.plugin */
const oracleLintPlugin: Plugin & { readonly meta: { readonly name: "msch-oracle" } } = {
  meta: { name: "msch-oracle" },
  rules: {
    "no-test-exports-or-imports": noTestExportsOrImports,
    "oracle-file-only": oracleFileOnly,
    "no-disabled-oracle": noDisabledOracle,
    "pure-oracle-slots": pureOracleSlots,
    "no-production-in-oracle-slots": noProductionInOracleSlots,
    "no-tautological-check": noTautologicalCheck,
    "replayable-seed": replayableSeed,
    "probe-form": probeForm,
    "require-boundary-witness": requireBoundaryWitness,
  },
};

export default oracleLintPlugin;

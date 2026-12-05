import { runMain } from "@r_masseater/masseater-utils/node-main";

import { writeStyleTables } from "#/app/presets/features/build-style-table/index.ts";

const output = new URL("../src/app/presets/features/check-style/data", import.meta.url).pathname;
runMain("build-style-tables")(writeStyleTables(output));

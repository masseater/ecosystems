import { runMain } from "@r_masseater/masseater-utils/node-main";

import { writeStyleTables } from "#/presets/index.ts";

const output = new URL("../src/presets/check-style/data", import.meta.url).pathname;
runMain("build-style-tables")(writeStyleTables(output));

import { runMain } from "@r_masseater/node-repo/node-main";

import { writeStyleTables } from "#/presets/index.ts";

/**
 * Folder inside the check-style preset where the generated style tables are written, so the
 * published package ships them as data.
 * @hime5 fumx.build-style-tables.output
 */
const output = new URL("../src/presets/check-style/data", import.meta.url).pathname;
runMain("build-style-tables")(writeStyleTables(output));

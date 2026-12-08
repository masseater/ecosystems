import { runMain } from "@r_masseater/node-repo/node-main";

import { generateData } from "#/presets/index.ts";

/** @hime5 fu4.generate-data.output */
const output = new URL("../src/presets/upstream", import.meta.url).pathname;
runMain("generate-data")(generateData(output));

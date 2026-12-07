import { runMain } from "@r_masseater/masseater-utils/node-main";

import { generateData } from "#/presets/index.ts";

const output = new URL("../src/presets/upstream", import.meta.url).pathname;
runMain("generate-data")(generateData(output));

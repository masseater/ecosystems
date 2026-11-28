import { runMain } from "@r_masseater/node-main";

import { generateData } from "#/app/presets/features/generate-data/index.ts";

const output = new URL("../src/app/presets/shared/data", import.meta.url).pathname;
runMain("generate-data")(generateData(output));

import { runMain } from "@r_masseater/masseater-utils/node-main";

import { generateData } from "#/app/presets/features/generate-data/index.ts";

const output = new URL("../src/app/presets/shared/upstream", import.meta.url).pathname;
runMain("generate-data")(generateData(output));

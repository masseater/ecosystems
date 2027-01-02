import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { TEST_FILE_MARKER, SCRIPT_EXTENSION } from "./src/index.ts";

export default defineConfig({
  presets: {
    "published-library": { installSize: "1 MB" },
  },
  pack: await library({ directory: import.meta.dirname }),
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      build: { command: "vp pack", cache: lockedCache() },
    },
  },
  test: { include: [`src/**/*${TEST_FILE_MARKER}${SCRIPT_EXTENSION.ts}`] },
});

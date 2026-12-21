import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { TEST_FILE_MARKER, TYPESCRIPT_EXTENSION } from "./src/index.ts";

export default defineConfig({
  msch: { publish: { installSize: "1 MB" } },
  pack: await library({ directory: import.meta.dirname }),
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  test: { include: [`src/**/*${TEST_FILE_MARKER}${TYPESCRIPT_EXTENSION}`] },
});

import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      verify: { command: [], dependsOn: ["build"] },
      "build-style-tables": { command: "node bin/build-style-tables.ts", cache: false },
      "build-genre-tables": { command: "node bin/build-genre-tables.ts", cache: false },
      "find-habits": { command: "node bin/find-habits.ts", cache: false },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  plugins: [otlp()],
  test: {
    include: ["src/**/*.test.ts"],
  },
});

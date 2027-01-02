import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  presets: {
    "published-library": { installSize: "0 B" },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: { testTimeout: 60_000, include: ["src/**/*.test.ts"] },
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      build: { command: "vp pack", cache: lockedCache() },
    },
  },
});

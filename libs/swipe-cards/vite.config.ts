import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
    },
  },
  test: { include: ["src/**/*.test.ts"] },
});

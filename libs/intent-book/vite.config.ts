import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      build: { command: "vp pack", cache: lockedCache() },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    dts: false,
    outputOptions: { banner: "#!/usr/bin/env node" },
  }),
  test: { include: ["src/**/*.test.ts"], isolate: false },
});

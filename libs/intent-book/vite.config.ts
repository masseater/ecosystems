import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    dts: false,
    outputOptions: { banner: "#!/usr/bin/env node" },
  }),
  test: { include: ["src/**/*.test.ts"], isolate: false },
});

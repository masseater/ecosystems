import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { oracles: true },
  pack: await library({ directory: import.meta.dirname }),
  plugins: [otlp()],
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
});

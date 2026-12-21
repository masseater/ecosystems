import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { publish: { installSize: "0 B" } },
  plugins: [otlp()],
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
  },
});

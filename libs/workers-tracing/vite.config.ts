import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { OTEL_ENV, lapse } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { oracles: true, publish: { installSize: "0 B" } },
  run: {
    tasks: {
      test: { command: "vp test run", cache: { ...LOCKED, untrackedEnv: OTEL_ENV } },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  plugins: [lapse()],
  pack: {
    entry: { main: "bin/workers-traces.ts" },
    platform: "node",
    sourcemap: true,
    publint: { strict: true },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});

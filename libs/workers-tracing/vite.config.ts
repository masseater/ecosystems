import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    msch: { oracles: true, publish: { installSize: "0 B" } },
    run: {
      tasks: {
        test: { command: "vp test run", cache: lockedCache() },
        build: { command: "vp pack", cache: lockedCache() },
      },
    },
    plugins: [lapse()],
    pack: {
      entry: { main: "bin/workers-traces.ts" },
      platform: "node",
      sourcemap: true,
      publint: { strict: true },
    },
    test: { testTimeout: 60_000, include: ["src/**/*.test.ts"] },
  }),
);

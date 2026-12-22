import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    msch: { oracles: true, publish: { installSize: "0 B" } },
    run: {
      tasks: {
        test: { command: "vp test run", cache: LOCKED },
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
  }),
);

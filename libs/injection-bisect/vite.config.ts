import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    presets: {
      "published-library": { installSize: "205 MB" },
    },
    run: {
      tasks: {
        test: { command: "vp test run", cache: lockedCache() },
        build: { command: "vp pack", cache: lockedCache() },
      },
    },
    pack: [
      {
        entry: ["src/index.ts"],
        platform: "neutral",
        unbundle: true,
        sourcemap: true,
        publint: { strict: true },
        dts: {
          generator: "tsrs",
        },
      },
      {
        entry: { main: "bin/injection-bisect.ts" },
        platform: "node",
        sourcemap: true,
      },
    ],
    plugins: [lapse()],
    test: {
      include: ["src/**/*.test.ts"],
    },
  }),
);

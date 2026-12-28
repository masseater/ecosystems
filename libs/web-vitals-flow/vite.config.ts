import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { lapse, withOtelEnv } from "@r_masseater/workers-otel/lapse";
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

export default defineConfig(
  withOtelEnv({
    msch: {
      publish: { installSize: "173 MB" },
      devDependencies: {
        "lapse が Vitest のスパンを送るとき、OpenTelemetry の SDK を読み込む": {
          use: ["instrumentation"],
        },
      },
    },
    run: {
      tasks: {
        test: { command: "vp test run", cache: lockedCache() },
        build: { command: "vp pack", cache: lockedCache() },
      },
    },
    plugins: [lapse(), otlp()],
    pack: {
      entry: { main: "bin/web-vitals-flow.ts" },
      platform: "node",
      sourcemap: true,
      publint: { strict: true },
    },
    test: {
      include: ["src/**/*.test.ts", "bin/**/*.test.ts"],
      testTimeout: 120_000,
    },
  }),
);

import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { otlp } from "./src/vitest-otlp.ts";

export default defineConfig({
  msch: {
    oracles: true,
    publish: { installSize: "0 B" },
    dependencies: {
      "Vitest takes the spans of test files, imports and tests only from an OpenTelemetry SDK that it starts itself":
        { use: ["instrumentation"] },
    },
    devDependencies: {
      "OTLP の受け口は OpenTelemetry の SDK から送ってテストする": { use: ["instrumentation"] },
      "Workers のスパンは Miniflare で Worker を動かしてテストする": {
        dependencies: ["miniflare"],
      },
    },
  },
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      build: { command: "vp pack", cache: lockedCache() },
      generate: { command: "buf generate", cache: false },
      verify: { command: [], dependsOn: ["build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    groups: [
      { subpaths: ["./vitest-otlp/tail-worker"], platform: "neutral" },
      {
        subpaths: ["./analytics-engine", "./app-name", "./r2-archive", "./workers-tracing/*"],
        platform: "neutral",
        deps: {
          neverBundle: [
            /^(?:cloudflare:|node:|alchemy|@alchemy\.run\/|@effect\/platform-node-shared)/u,
          ],
        },
      },
    ],
  }),
  test: {
    isolate: false,
    testTimeout: 60_000,
    projects: [
      { extends: true, plugins: [otlp()], test: { name: "node", include: ["src/**/*.test.ts"] } },
    ],
  },
});

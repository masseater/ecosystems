import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { otlp } from "./src/vitest-otlp.ts";

export default defineConfig({
  msch: {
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
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      generate: { command: "buf generate", cache: false },
      verify: { command: [], dependsOn: ["build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    groups: [
      { subpaths: ["./vitest-otlp/tail-worker"], platform: "neutral", dts: false },
      {
        subpaths: ["./app-name", "./workers-tracing/*"],
        platform: "neutral",
        deps: {
          neverBundle: [
            /^cloudflare:/u,
            /^node:/u,
            /^alchemy/u,
            /^@alchemy\.run\//u,
            /^@effect\/platform-node/u,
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

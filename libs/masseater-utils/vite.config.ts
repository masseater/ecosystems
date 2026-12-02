import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { otlp } from "./src/app/vitest-otlp.ts";

const common = { fixedExtension: true, sourcemap: true } as const;

export default defineConfig({
  msch: {
    publish: { installSize: "0 B" },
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
    },
  },
  plugins: [otlp()],
  pack: [
    {
      ...common,
      entry: { "plugin-kit": "src/app/plugin-kit.ts" },
      platform: "node",
      deps: { alwaysBundle: [/^effect(?:\/|$)/u] },
      publint: { strict: true },
      dts: true,
    },
    {
      ...common,
      entry: {
        "model-server": "src/app/model-server.ts",
        "model-server-process": "src/app/model-server-process.ts",
      },
      platform: "node",
      deps: { alwaysBundle: [/^effect(?:\/|$)/u, /^@effect\//u] },
      publint: { strict: true },
      dts: true,
    },
    {
      ...common,
      entry: { skerm: "src/app/skerm.ts" },
      platform: "browser",
      publint: { strict: true },
      dts: true,
    },
    {
      ...common,
      entry: {
        "node-main": "src/app/node-main.ts",
        "hook-flags": "src/app/hook-flags.ts",
        "github-workflow": "src/app/github-workflow.ts",
        "mapped-import": "src/entities/segment/index.ts",
        "mapped-import-mapper": "src/features/map-content/index.ts",
        "mapped-import-vite": "src/features/import-content/index.ts",
        kestrion: "src/app/kestrion.ts",
        "kestrion-npm": "src/app/kestrion-npm.ts",
        "kestrion-pnpm": "src/app/kestrion-pnpm.ts",
        "kestrion-node": "src/app/kestrion-node.ts",
        "vitest-otlp": "src/app/vitest-otlp.ts",
        "vitest-otlp-setup": "src/app/vitest-otlp-setup.ts",
        "vitest-otlp-semconv": "src/app/vitest-otlp-semconv.ts",
        "vitest-otlp-workers": "src/app/vitest-otlp-workers.ts",
        "vitest-otlp-collector-files": "src/app/vitest-otlp-collector-files.ts",
        "usage-meter": "src/app/usage-meter.ts",
        "usage-meter-report": "src/app/usage-meter-report.ts",
      },
      platform: "node",
      publint: { strict: true },
      dts: true,
    },
    {
      ...common,
      entry: {
        "vitest-otlp-tail-to-otlp": "src/app/vitest-otlp-tail-to-otlp.ts",
      },
      platform: "neutral",
      dts: false,
    },
    {
      ...common,
      entry: {
        "app-name": "src/app/app-name.ts",
        "workers-tracing-alchemy": "src/app/workers-tracing-alchemy.ts",
        "workers-tracing-browser-logs": "src/app/workers-tracing-browser-logs.ts",
        "workers-tracing-browser-spans": "src/app/workers-tracing-browser-spans.ts",
        "workers-tracing-effect-tracing": "src/app/workers-tracing-effect-tracing.ts",
        "workers-tracing-effect-tracing.plain": "src/app/workers-tracing-effect-tracing.plain.ts",
        "workers-tracing-elysia": "src/app/workers-tracing-elysia.ts",
        "workers-tracing-elysia.plain": "src/app/workers-tracing-elysia.plain.ts",
        "workers-tracing-tanstack-start": "src/app/workers-tracing-tanstack-start.ts",
        "workers-tracing-tanstack-start.plain": "src/app/workers-tracing-tanstack-start.plain.ts",
        "workers-tracing-trace-sink": "src/app/workers-tracing-trace-sink.ts",
        "workers-tracing-workers-ai": "src/app/workers-tracing-workers-ai.ts",
      },
      platform: "neutral",
      publint: { strict: true },
      dts: true,
      external: [
        /^cloudflare:/u,
        /^node:/u,
        /^alchemy/u,
        /^@alchemy\.run\//u,
        /^@effect\/platform-node/u,
      ],
    },
  ],
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
  },
});

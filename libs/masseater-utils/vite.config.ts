import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { otlp } from "./src/app/vitest-otlp.ts";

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
      verify: { command: [], dependsOn: ["cargo"] },
      cargo: {
        command:
          "cargo fmt -p effect2rs-conformance --check && cargo clippy -p effect2rs-conformance --all-targets --locked -- -D warnings",
        cache: {
          input: [
            ...(await cargoInputs({
              directory: `${import.meta.dirname}/effect2rs-conformance`,
            })),
          ],
          output: [],
        },
      },
    },
  },
  plugins: [otlp()],
  pack: await library({
    directory: import.meta.dirname,
    dts: true,
    groups: [
      {
        subpaths: ["./plugin-kit"],
        deps: { alwaysBundle: [/^effect(?:\/|$)/u] },
      },
      {
        subpaths: ["./model-server", "./model-server/process"],
        deps: { alwaysBundle: [/^effect(?:\/|$)/u, /^@effect\//u] },
      },
      { subpaths: ["./skerm"], platform: "browser" },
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
    include: ["src/**/*.test.ts"],
    testTimeout: 60_000,
  },
});

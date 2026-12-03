import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

import { otlp } from "./src/app/vitest-otlp.ts";

const cargo = {
  input: [
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/desktop-shell` })),
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/media-notes` })),
  ],
  output: [],
};

const DOM_TESTS = "src/shared/lib/backdrop-palette.test.ts";

export default defineConfig({
  msch: {
    publish: { installSize: "0 B" },
    dependencies: {
      "Vitest takes the spans of test files, imports and tests only from an OpenTelemetry SDK that it starts itself":
        { use: ["instrumentation"] },
      "Browsers are auto-instrumented only by the official OpenTelemetry Browser SDK": {
        use: ["instrumentation"],
      },
    },
    devDependencies: {
      "The telemetry entry is built and tested against the official OpenTelemetry Browser SDK": {
        use: ["instrumentation"],
      },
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
      verify: { command: [], dependsOn: ["build", "codegen:check"] },
      "cargo-test": {
        command: "cargo test -p desktop-shell -p media-notes --locked",
        cache: cargo,
      },
      codegen: { command: "node bin/codegen.ts", cache: false },
      "codegen:check": { command: "node bin/codegen.ts --check", cache: LOCKED },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    dts: true,
    groups: [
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
    testTimeout: 60_000,
    projects: [
      {
        extends: true,
        plugins: [otlp()],
        test: { name: "node", include: ["src/**/*.test.ts"], exclude: [DOM_TESTS] },
      },
      { extends: true, test: { name: "dom", include: [DOM_TESTS], environment: "happy-dom" } },
    ],
  },
});

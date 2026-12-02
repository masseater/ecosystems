import { otlp } from "@r_masseater/masseater-utils/vitest-otlp";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  pack: {
    entry: { index: "src/app/index.ts", server: "src/app/server.ts" },
    platform: "node",
    sourcemap: true,
    fixedExtension: true,
    deps: { alwaysBundle: [/^effect(?:\/|$)/u, /^@effect\//u, /^@r_masseater\/masseater-utils/u] },
    dts: { generator: "tsgo" },
    publint: { strict: true },
  },
  plugins: [otlp()],
  test: { include: ["src/**/*.test.ts"], testTimeout: 60_000 },
});

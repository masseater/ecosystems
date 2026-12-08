import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { otlp } from "@r_masseater/workers-otel/vitest-otlp";
import { defineConfig } from "vite-plus";

/**
 * Rust source files whose changes invalidate the cached cargo and native build tasks.
 * @hime5 veltrion.vite-config.cargo-inputs
 */
const inputs = await cargoInputs({ directory: import.meta.dirname });

export default defineConfig({
  run: {
    tasks: {
      verify: { command: [], dependsOn: ["build"] },
      "cargo-test": {
        command: "cargo test -p veltrion --locked",
        cache: { input: [...inputs], output: [] },
      },
      native: {
        command: "node bin/build-native.ts --mode dev",
        cache: { input: [...inputs, "package.json"], output: ["native/veltrion.*"] },
      },
      "native:release": {
        command: "node bin/build-native.ts --mode release",
        cache: { input: [...inputs, "package.json"], output: ["native/release/*"] },
      },
      build: { command: "vp pack", dependsOn: ["native"], cache: LOCKED },
      test: { command: "vp test run", dependsOn: ["cargo-test"], cache: LOCKED },
      "release:linux": { command: "node bin/build-native.ts --mode asset", cache: false },
      "release:macos": { command: "node bin/build-native.ts --mode asset", cache: false },
      "release:windows": { command: "node bin/build-native.ts --mode asset", cache: false },
      "release:check:linux": { command: "node bin/check-release.ts", cache: false },
      "release:check:macos": { command: "node bin/check-release.ts", cache: false },
      "release:check:windows": { command: "node bin/check-release.ts", cache: false },
    },
  },
  pack: {
    entry: { main: "bin/veltrion.ts" },
    platform: "node",
    fixedExtension: true,
    publint: { strict: true },
  },
  plugins: [otlp()],
  test: {
    include: ["src/**/*.test.ts"],
  },
});

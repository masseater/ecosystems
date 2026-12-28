import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

/** @hime5 desktop-shell.vite-config.cargo-cache */
const cargo = {
  input: [
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/desktop-shell` })),
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/media-notes` })),
  ],
  output: [],
};

/** @hime5 desktop-shell.vite-config.blood-sources */
const blood = ["native/blood/*.blood", "src/desktop-build-blood.ts", "bin/build-blood.ts"];

export default defineConfig({
  msch: {
    publish: { installSize: "0 B" },
    dependencies: {
      "Browsers are auto-instrumented only by the official OpenTelemetry Browser SDK": {
        use: ["instrumentation"],
      },
    },
    devDependencies: {
      "The telemetry entry is built and tested against the official OpenTelemetry Browser SDK": {
        use: ["instrumentation"],
      },
    },
  },
  run: {
    tasks: {
      test: { command: "vp test run", cache: lockedCache() },
      blood: {
        command: "node bin/build-blood.ts",
        cache: { input: [...blood, "package.json"], output: ["native/desktop-shell/prebuilt/**"] },
      },
      build: { command: "vp pack", dependsOn: ["blood"], cache: lockedCache() },
      verify: { command: [], dependsOn: ["build", "codegen:check"] },
      "cargo-test": {
        command: "cargo nextest run -p desktop-shell -p media-notes --locked --no-tests=pass",
        dependsOn: ["blood"],
        cache: { ...cargo, input: [...cargo.input, ...blood] },
      },
      codegen: { command: "node bin/codegen.ts", cache: false },
      "codegen:check": { command: "node bin/codegen.ts --check", cache: lockedCache() },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: { testTimeout: 60_000, include: ["src/**/*.test.ts"] },
});

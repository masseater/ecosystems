import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

const cache = {
  input: [
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/desktop-shell` })),
    ...(await cargoInputs({ directory: `${import.meta.dirname}/native/media-notes` })),
  ],
  output: [],
};

const packages = "-p desktop-shell -p media-notes";

export default defineConfig({
  msch: {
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
      test: { command: "vp test run", cache: LOCKED },
      build: { command: "vp pack", cache: LOCKED },
      verify: { command: [], dependsOn: ["build", "cargo", "codegen:check"] },
      cargo: {
        command: `cargo fmt ${packages} --check && cargo clippy ${packages} --all-targets --locked -- -D warnings`,
        cache,
      },
      "cargo-test": { command: `cargo test ${packages} --locked`, cache },
      codegen: { command: "node bin/codegen.ts", cache: false },
      "codegen:check": { command: "node bin/codegen.ts --check", cache: LOCKED },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: {
    include: ["src/**/*.test.ts"],
    server: { deps: { inline: ["@effect/vitest"] } },
  },
});

import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { defineConfig } from "vite-plus";

/** @hime5 napi-telemetry.vite-config.inputs Files that affect the Rust crate, used as the cache inputs of its cargo test task. */
const inputs = await cargoInputs({ directory: import.meta.dirname });

export default defineConfig({
  run: {
    tasks: {
      "cargo-test": {
        command: "cargo test -p napi-telemetry --locked",
        cache: { input: [...inputs], output: [] },
      },
    },
  },
});

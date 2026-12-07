import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { defineConfig } from "vite-plus";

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

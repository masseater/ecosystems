import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      test: {
        command: "vp test run",
        dependsOn: [{ task: "native", from: ["dependencies", "devDependencies"] }],
        cache: LOCKED,
      },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: { include: ["src/**/*.test.ts"], pool: "threads" },
});

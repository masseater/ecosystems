import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { DEPENDENCY_SECTION } from "@r_masseater/node-repo/kestrion";
import { defineConfig } from "vite-plus";

export default defineConfig({
  msch: { fallow: { ignorePatterns: ["src/lint-repository.ts"] } },
  run: {
    tasks: {
      test: {
        command: "vp test run",
        dependsOn: [
          {
            task: "native",
            from: [DEPENDENCY_SECTION.dependencies, DEPENDENCY_SECTION.devDependencies],
          },
        ],
        cache: LOCKED,
      },
      build: { command: "vp pack", cache: LOCKED },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: { include: ["src/**/*.test.ts"], pool: "threads" },
});

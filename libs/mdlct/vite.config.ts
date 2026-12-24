import { DEPENDENCY_SECTION } from "@r_masseater/glossary";
import { library } from "@r_masseater/msch/library";
import { lockedCache } from "@r_masseater/msch/locked-inputs";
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
        cache: lockedCache(),
      },
      build: { command: "vp pack", cache: lockedCache() },
    },
  },
  pack: await library({ directory: import.meta.dirname }),
  test: { include: ["src/**/*.test.ts"], pool: "threads", testTimeout: 60_000 },
});

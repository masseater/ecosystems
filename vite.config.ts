import { defineConfig } from "@r_masseater/msch";
import { structure } from "@r_masseater/wism-rules";

export default defineConfig({
  presets: {
    "usage-report": { endpoint: "https://telemetry.masseater.dev" },
  },
  wism: {
    extends: [
      structure({
        kinds: [
          {
            name: "shared action",
            marker: "action.yml",
            paths: [".github/shared-actions/*"],
            placements: [
              {
                files: ["**/*.ts"],
                allow: ["*.ts"],
                message:
                  "sits in a folder of the action. Keep every script next to its action.yml.",
              },
            ],
          },
          {
            name: "code that the shared actions share",
            marker: "runner.ts",
            paths: [".github/shared-actions/shared"],
            placements: [
              {
                files: ["**/*.ts"],
                allow: ["*.ts"],
                message: "sits in a folder. Keep the shared scripts next to runner.ts.",
              },
            ],
          },
        ],
      }),
    ],
  },
  run: { cache: { remote: { url: "https://task-cache.masseater.dev/projects" } } },
  test: {
    projects: [
      { test: { name: "actions", root: ".github/shared-actions", include: ["*/*.test.ts"] } },
    ],
  },
  gitHooks: {
    "pre-commit": ["GOMEMLIMIT=4GiB vp staged", "vp exec msch --staged"],
  },
  skills: {
    "artouc/stop-describe-ui": {
      commit: "251a859f6e40645030e1ae69fa4b501c851eac9c",
      root: "skills",
      skills: ["stop-describing-ui"],
    },
  },
});

import { defineConfig } from "@r_masseater/msch";

export default defineConfig({
  msch: { usage: { endpoint: "https://telemetry.masseater.dev" } },
  fallow: {
    production: true,
    ignoreDependencies: ["@material-symbols/svg-400"],
    framework: [
      {
        name: "shared-actions",
        detection: { type: "fileExists", pattern: ".github/shared-actions/*/action.yml" },
        entryPointRole: "runtime",
        entryPoints: [".github/shared-actions/*/*.ts"],
      },
    ],
  },
  dependencies: {
    "anomalyco/blood": {
      version: "0.0.25",
      assets: {
        "linux-x64": "blood-{version}-linux-x86_64.tar.gz",
        "linux-arm64": "blood-{version}-linux-arm64.tar.gz",
        "darwin-arm64": "blood-{version}-macos-arm64.tar.gz",
        "win32-x64": "blood-{version}-windows-x86_64.zip",
      },
    },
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
    "Effect-TS/skills": {
      commit: "155c50c911f9c99c294ef8a4461981c5bbe6453e",
      root: "skills",
      skills: ["effect-ts"],
    },
    "elysiajs/skills": {
      commit: "1466d85aa4f2a0fec91f71311e65bbfa91aa7dc5",
      skills: ["elysiajs"],
    },
    "shadcn-ui/ui": {
      commit: "7d685c2bd1f478c9227ccf762c5724d98d15bbcd",
      root: "skills",
      skills: ["shadcn"],
    },
  },
});

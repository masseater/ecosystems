import { cargoInputs } from "@r_masseater/msch/cargo-inputs";
import { repositoryConfig } from "@r_masseater/msch/config";
import { workspaceSettings } from "@r_masseater/msch/workspace-settings";
import { defineConfig } from "vite-plus";

const workspace = await workspaceSettings({ root: import.meta.dirname });

export default defineConfig({
  ...repositoryConfig({
    workspace,
    cargo: { inputs: await cargoInputs({ directory: import.meta.dirname }) },
    usage: { endpoint: "https://telemetry.masseater.dev" },
    fallow: {
      production: true,
      entry: ["*/*/bin/*.ts"],
      dynamicallyLoaded: ["**/*.d.*.ts"],
      usedClassMembers: [
        { implements: "LegacySymbol", members: ["getName", "getDeclarations"] },
        {
          implements: "LegacyType",
          members: [
            "symbol",
            "aliasSymbol",
            "types",
            "getSymbol",
            "getProperty",
            "getProperties",
            "getCallSignatures",
          ],
        },
      ],
      ignoreDependencies: ["@effect/language-service", "oxlint-tsgolint"],
      boundaries: {
        zones: [
          { name: "tests", patterns: ["**/*.test.*", "**/*.test.*.*"] },
          { name: "libs", patterns: ["libs/**"] },
          { name: "tools", patterns: ["tools/**"], autoDiscover: ["tools"] },
        ],
        rules: [
          { from: "libs", allow: [] },
          { from: "tools", allow: ["libs"] },
        ],
      },
      ignorePatterns: [
        ".claude/**",
        ".github/shared-actions/**",
        "**/generated/**",
        "**/fixtures/**",
        "**/upstream/**",
      ],
      duplicates: { ignore: ["**/routeTree.gen.ts"] },
      framework: [
        {
          name: "vite-plus",
          enablers: ["vite-plus"],
          entryPoints: ["vite.config.ts"],
          toolingDependencies: ["@ast-grep/cli", "eslint-plugin-no-comments", "publint"],
        },
      ],
    },
    textlint: {
      properNouns: ["個人情報保護法"],
    },
    run: {
      remoteCache: "https://task-cache.masseater.dev/projects/ecosystems",
    },
    gitHooks: {
      "pre-commit": [
        "GOMEMLIMIT=4GiB vp staged",
        "vp run --filter @r_masseater/h56m build",
        "vp exec msch --staged",
      ],
    },
  }),
  test: {
    projects: [
      ...workspace.testProjects,
      { test: { name: "actions", root: ".github/shared-actions", include: ["*/*.test.ts"] } },
    ],
    passWithNoTests: true,
  },
  skills: {
    "artouc/stop-describe-ui": {
      commit: "251a859f6e40645030e1ae69fa4b501c851eac9c",
      root: "skills",
      skills: ["stop-describing-ui"],
    },
    "better-auth/skills": {
      commit: "20c9e88a5c007461a703f1c213572b073196113e",
      skills: [
        "better-auth-best-practices",
        "better-auth-security-best-practices",
        "email-and-password-best-practices",
      ],
    },
    "cloudflare/skills": {
      commit: "47dfc2ce969bf62acf8bc231198ade4bb02712e0",
      root: "skills",
      skills: ["cloudflare", "workers-best-practices"],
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
    "feature-sliced/skills": {
      commit: "5e95aaebb84541742686e56352b7569acf4306f1",
      skills: ["feature-sliced-design"],
    },
    "mkosir/typescript-style-guide": {
      commit: "170074a0df9b07f4a4a78e3596ec1edf06a14da7",
      root: "skills",
      skills: ["typescript-discriminated-unions", "typescript-variables"],
    },
    "nanaism/yomiyasu": {
      commit: "3979c750b5e1fe9892bd47bb354f0fb51d534ff2",
      root: "skills",
      skills: ["yomiyasu"],
    },
    "obra/superpowers": {
      commit: "22f0b463e7a5e579904dd6211a520321035526f7",
      root: "skills",
      skills: ["systematic-debugging", "verification-before-completion"],
    },
    "philtzjp/skills": {
      commit: "c564444ab816e9f1eb69f6625831ceb3a4bcadad",
      root: ".agents/skills",
      skills: [
        "analytics",
        "api-design",
        "commit-and-git",
        "conventions",
        "cursor-hook-authoring",
        "data-migration",
        "db",
        "e2e-testing",
        "e2etest",
        "errorpage",
        "github",
        "google-analytics",
        "hono",
        "issue-branch-pr-flow",
        "japanese",
        "japanese-writing",
        "knowledge-elicitation",
        "m4l-project",
        "refresh-skills",
        "skill-escalation",
        "skill-selection",
        "turborepo",
        "typescript-monorepo",
      ],
    },
    "shadcn-ui/ui": {
      commit: "785028269797bb650d76465df23536869651bf3b",
      root: "skills",
      skills: ["shadcn"],
    },
  },
  tools: {
    "open-telemetry/opentelemetry-collector-releases": {
      version: "0.166.0",
      bin: ["otelcol"],
      assets: {
        "darwin-arm64": "otelcol_{version}_darwin_arm64.tar.gz",
        "darwin-x64": "otelcol_{version}_darwin_amd64.tar.gz",
        "linux-arm64": "otelcol_{version}_linux_arm64.tar.gz",
        "linux-x64": "otelcol_{version}_linux_amd64.tar.gz",
        "win32-x64": "otelcol_{version}_windows_amd64.tar.gz",
      },
    },
    "open-telemetry/weaver": {
      version: "0.28.0",
      assets: {
        "darwin-arm64": "weaver-aarch64-apple-darwin.tar.xz",
        "darwin-x64": "weaver-x86_64-apple-darwin.tar.xz",
        "linux-arm64": "weaver-aarch64-unknown-linux-gnu.tar.xz",
        "linux-x64": "weaver-x86_64-unknown-linux-gnu.tar.xz",
        "win32-x64": "weaver-x86_64-pc-windows-msvc.zip",
      },
    },
  },
  msch: {
    workspaceAgentsMd: true,
  },
});

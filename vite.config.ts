import { repositoryConfig } from "@r_masseater/msch/config";
import { INSTRUMENTATION, decisionRules, requiredStack, tracedRules } from "@r_masseater/msch/lint";
import { workspaceSettings } from "@r_masseater/msch/workspace-settings";
import { defineConfig } from "vite-plus";

const workspace = await workspaceSettings({
  root: import.meta.dirname,
  ruleSets: { decision: decisionRules, traced: tracedRules },
  dependencySets: { instrumentation: requiredStack[INSTRUMENTATION] ?? [] },
});

export default defineConfig({
  ...repositoryConfig({
    workspace,
    overrides: [
      {
        files: [".github/shared-actions/**/*.ts"],
        rules: {
          "baseline-js/use-baseline": "off",
          "effecttsgo/async-function": "off",
          "effecttsgo/global-console": "off",
          "effecttsgo/global-fetch": "off",
          "effecttsgo/global-json": "off",
          "effecttsgo/missing-pipeable-signature": "off",
          "effecttsgo/node-builtin-import": "off",
          "effecttsgo/prefer-effect-array": "off",
          "effecttsgo/prefer-effect-record": "off",
          "effecttsgo/prefer-effect-string": "off",
          "effecttsgo/process-env": "off",
          "eslint/no-console": "off",
          "eslint/no-undefined": "off",
          "import/no-relative-parent-imports": "off",
          "node/no-process-env": "off",
          "node/no-sync": "off",
          "oxc/no-async-await": "off",
          "unicorn/no-process-exit": "off",
        },
      },
    ],
    secrets: {
      lines: [],
      paths: [
        String.raw`(^|/)fixtures/[^/]+\.tgz!`,
        String.raw`/fixtures/actionlint/`,
        String.raw`/audit-workflows/fixtures/`,
        String.raw`/h56m(-presets)?/src/app/fixtures/`,
        String.raw`/h56m/presets/betterleaks\.toml$`,
      ],
    },
    textlint: {
      ignores: ["**/.cache/**", "**/fixtures/**"],
      kanji: [
        "個人情報保護法",
        "中小企業基盤整備機構",
        "小規模企業共済",
        "中小企業倒産防止共済",
        "情報処理推進機構",
        "情報通信研究機構",
        "国立情報学研究所",
        "日本情報経済社会推進協会",
        "国立研究開発法人",
        "大学共同利用機関",
      ],
      technicalWriting: {
        "no-exclamation-question-mark": {
          allow: ["ぶいあーる!", "超かぐや姫!", "超かぐや姫！", "Beat This!"],
        },
      },
      rules: { "@r_masseater/preset-ja": { "no-taigendome": false } },
    },
    run: {
      remoteCache: "https://task-cache.masseater.dev/projects/ecosystems",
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
      commit: "ff191de7d903788eceaf516a514ae7d3b56b924a",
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
    "masseater/skills": {
      commit: "b1b6613275422c7788e804e5dbec877544d92747",
      root: "plugins/masseater-skills/skills",
      skills: "all",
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
      commit: "c1ead5c92572ce6e95dc7bb3221feaf2b3aa59a7",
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

/** @hime5 fu4.test.skill-lint.expected-config */
export const EXPECTED_CONFIG = `import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

const fu4: Fu4Config = {
  extends: [recommended()],
  settings: {
    actionlint: { "self-hosted-runner": { labels: ["gpu"] } },
    zizmor: { online: false },
  },
  rules: { "zizmor/unpinned-uses": "warn" },
  overrides: [
    {
      files: [".github/workflows/release.yml"],
      rules: { "practices/full-history-checkout": "off" },
    },
  ],
  ignores: [".github/workflows/vendored-*.yml"],
};

export default defineConfig({ fu4 });
`;

/** @hime5 fu4.test.skill-lint.mistake-config */
export const MISTAKE_CONFIG = `import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

const fu4: Fu4Config = {
  extends: [recommended()],
  settings: {
    actionlint: { "self-hosted-runner": { labels: ["gpu"] } },
    zizmor: { online: false },
  },
  rules: { "unpinned-uses": "warn" },
  overrides: [
    {
      files: [".github/workflows/release.yml"],
      rules: { "full-history-checkout": "off" },
    },
  ],
  ignores: [".github/workflows/vendored-*.yml"],
};

export default defineConfig({ fu4 });
`;

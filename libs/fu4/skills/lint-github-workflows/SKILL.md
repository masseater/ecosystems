---
name: lint-github-workflows
description: Use when a repository must lint its GitHub Actions workflows, action.yml files, Dependabot config or pre-commit configs with @r_masseater/fu4 (actionlint's checks, zizmor's security audits and a few practices in one run), configured in the fu4 section of vite.config.ts, and when that lint has to be tuned - a check made a warning or turned off for some files, a file left out, self-hosted runner labels or configuration variables accepted, the audits kept from querying GitHub in CI, or zizmor's own rule config applied. Also use when fu4 reports nothing although it should, when a rule setting seems to have no effect, or when vite.config.ts fails to load after fu4 was added. For writing a new check, use write-workflow-rules.
---

# lint-github-workflows

fu4 reads its settings from the `fu4` key of `vite.config.ts` in the directory it runs in. Without that key it has no rules, prints nothing and exits with 0, so a missing config looks like a clean repository.

## Setup

Install the package and its peers: `npm install -D @r_masseater/fu4 effect @effect/platform-node-shared vite vite-plus`. It needs Node.js 26.13.1 or later and ships its parser as a native addon for `darwin-arm64`, `linux-x64-gnu` and `win32-x64-msvc` only; on another platform every run fails while loading the addon.
Write the `fu4` section. The official rules come only from `recommended()` of `@r_masseater/fu4/presets`; it turns on every rule of the `actionlint`, `zizmor` and `practices` plugins as errors.

```ts
import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

const fu4: Fu4Config = {
  extends: [recommended()],
};

export default defineConfig({ fu4 });
```

Importing `Fu4Config` from `@r_masseater/fu4/vite` also adds the `fu4` key to the type of `defineConfig`. It must stay a type import: see the first mistake below.

Run `npx fu4` (or `vp exec fu4`) in the directory that holds `vite.config.ts`, which must be inside a Git repository. It prints `path:line:column: message [plugin/rule]` and exits with 1 when at least one finding has the severity `error`.

## Core Patterns

### Know which files are linted

Without arguments fu4 lints the files Git lists (tracked, or untracked and not ignored) among `.github/workflows/*.yml`, `.github/workflows/*.yaml`, `**/action.yml`, `**/action.yaml`, `.github/dependabot.yml`, `.github/dependabot.yaml`, `.pre-commit-config.yaml` and `.pre-commit-hooks.yaml`, minus files with the `linguist-vendored` or `linguist-generated` attribute in `.gitattributes`. Pathspec arguments (`npx fu4 .github/workflows/ci.yml`) narrow the list, but a file whose path is not one of those kinds is skipped silently even when named.

### Change one rule, everywhere or for some files

Every rule id is `<plugin>/<rule>`: `actionlint/<rule>`, `zizmor/<audit>` or `practices/<rule>`. Print the ids that `recommended()` turns on with:

```sh
node --input-type=module -e 'import { recommended } from "@r_masseater/fu4/presets"; for (const preset of recommended().extends) console.log(Object.keys(preset.rules).join("\n"));'
```

The section's own keys come after the configs in `extends` and win. `overrides` apply in order to repository-relative paths that match their `files` globs; `ignores` removes files from the run entirely.

```ts
import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

const fu4: Fu4Config = {
  extends: [recommended()],
  rules: {
    "zizmor/unpinned-uses": "warn",
    "practices/workflow-cancel": "off",
  },
  overrides: [
    {
      files: [".github/workflows/release.yml"],
      rules: { "practices/full-history-checkout": "off" },
    },
  ],
  ignores: [".github/workflows/vendored-*.yml"],
};

export default defineConfig({ fu4 });
```

A value is `"error"`, `"warn"`, `"off"` or `[severity, options]`. `"warn"` findings are printed but do not make the exit code 1, so use it for a check the team is still fixing.

### Pass options to actionlint's checks and zizmor's audits

Preset options go in `settings`, under the plugin's name. `settings.actionlint` takes the keys of actionlint's `actionlint.yaml`; `settings.zizmor` takes zizmor's command-line options and its config file's `rules`.

```ts
import { recommended } from "@r_masseater/fu4/presets";
import type { Fu4Config } from "@r_masseater/fu4/vite";
import { defineConfig } from "vite-plus";

const fu4: Fu4Config = {
  extends: [recommended()],
  settings: {
    actionlint: {
      "self-hosted-runner": { labels: ["gpu", "linux-arm"] },
      "config-variables": ["DEPLOY_ENV"],
    },
    zizmor: {
      online: false,
      persona: "regular",
      minSeverity: "low",
      rules: {
        "unpinned-uses": { config: { policies: { "actions/*": "ref-pin", "*": "hash-pin" } } },
        "template-injection": { ignore: ["ci.yml:12"] },
      },
    },
  },
};

export default defineConfig({ fu4 });
```

| `settings.zizmor` key | Meaning                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `online`              | `false` skips every audit that queries GitHub; they run by default                             |
| `persona`             | `"regular"` (default), `"pedantic"` or `"auditor"`, as zizmor's `--persona`                    |
| `minSeverity`         | Lowest severity reported: `"informational"`, `"low"`, `"medium"` or `"high"`                   |
| `minConfidence`       | Lowest confidence reported: `"low"`, `"medium"` or `"high"`                                    |
| `rules`               | The `rules` section of a zizmor config: `disable`, `ignore`, `config` per audit                |
| `githubHost`          | Host the online audits query, such as a GitHub Enterprise Server host; `github.com` by default |

### Keep the audits deterministic in CI

The audits that query GitHub (such as `zizmor/impostor-commit`, `zizmor/stale-action-refs` and `zizmor/known-vulnerable-actions`) read a token from `ZIZMOR_GITHUB_TOKEN`, `GH_TOKEN` or `GITHUB_TOKEN`, in that order, and are skipped without one. A CI job that exports `GITHUB_TOKEN` therefore queries GitHub on every run, and a failed query is only logged as a warning. Set `settings.zizmor.online` to `false` when the lint must not depend on the network; leave it on where a token is available and those audits are wanted. Commits found reachable are cached in `node_modules/.cache/fu4/zizmor-reachable-commits.txt`.

### Lint from code

`lint({ root, files, config })` returns the diagnostics as an Effect; `lintText({ root, path, text, config, kind })` lints one text. `fu4Section(viteConfig)` turns a loaded `vite.config.ts` export into the config the CLI uses.

```ts
import { lint } from "@r_masseater/fu4";
import { recommended } from "@r_masseater/fu4/presets";
import { Effect } from "effect";

const diagnostics = await Effect.runPromise(
  lint({
    root: process.cwd(),
    files: [".github/workflows/ci.yml"],
    config: { extends: [recommended()], settings: { zizmor: { online: false } } },
  }),
);
for (const { path, line, column, rule, severity, message } of diagnostics) {
  console.log(`${path}:${line}:${column} ${severity} ${rule} ${message}`);
}
```

## Common Mistakes

### Importing `@r_masseater/fu4/vite` for its side effect

```ts
import "@r_masseater/fu4/vite";
```

The `./vite` export has only a `types` condition, so loading `vite.config.ts` fails with `No known conditions for "./vite" specifier` and nothing is linted. Write `import type { Fu4Config } from "@r_masseater/fu4/vite";` and type the section with it, as in Setup; a type import is erased before the config runs. Source: the `exports` of [package.json](../../package.json) and [vite.ts](../../src/vite.ts).

### HIGH: naming a rule without its plugin

```ts
import type { Fu4Config } from "@r_masseater/fu4";
import { recommended } from "@r_masseater/fu4/presets";

export const fu4: Fu4Config = {
  extends: [recommended()],
  rules: { "unpinned-uses": "warn" },
};
```

Only `<plugin>/<rule>` ids reach a rule. An id without a known plugin, or with a misspelled rule, is dropped without any message, so the rule keeps its old severity. Write `"zizmor/unpinned-uses": "warn"`, and copy ids from the command above. Source: `ruleOf` in [resolve.ts](../../src/rule/resolve.ts).

### HIGH: passing preset options to a function

`recommended()` takes no options, and `@r_masseater/fu4/presets` exports no `actionlint` or `zizmor` function. Put preset options in `settings.actionlint` and `settings.zizmor` as above. To leave out a whole group of audits, turn their ids `"off"` in `rules`. Source: [presets/index.ts](../../src/presets/index.ts) and [presets.ts](../../src/presets/presets.ts).

### HIGH: replacing settings by accident

Each plugin's entry in `settings` is replaced whole by a later layer, not merged. A `settings.zizmor` in the section replaces any `settings.zizmor` from a config in `extends`, so write every zizmor option in one place. Source: `flattenConfig` in [extend.ts](../../src/rule/extend.ts).

### MEDIUM: an invalid zizmor setting

A value outside the table, such as `persona: "strict"`, does not get ignored: the first zizmor rule fails the whole run with `fu4 rule zizmor/<audit> failed on <file>: ... invalid zizmor settings`. Fix the value named in the message. Source: `check` in [audit-workflows/rule.ts](../../src/presets/audit-workflows/rule.ts) and [settings.ts](../../src/presets/audit-workflows/settings.ts).

## Completion

Run `npx fu4` in the directory with `vite.config.ts` and check that:

- it prints findings of each plugin you expect on a file known to break one of its rules (an empty output with exit code 0 on such a file means the `fu4` section is missing or not loaded);
- every finding you made a warning or turned off for some files is absent or not counted in the exit code, and ignored files never appear;
- the exit code is 1 exactly when an `error` finding remains.

If the config fails to load, the message names the import that failed.

## 出典

- [README.md](../../README.md)
- [config/types.ts](../../src/config/types.ts)
- [lint.ts](../../src/lint.ts)
- [section.ts](../../src/section.ts)
- [source/kind.ts](../../src/source/kind.ts)
- [check-workflows/settings.ts](../../src/presets/check-workflows/settings.ts)
- [audit-workflows/config-decode.ts](../../src/presets/audit-workflows/config-decode.ts)
- [lint.test.ts](../../src/lint.test.ts)

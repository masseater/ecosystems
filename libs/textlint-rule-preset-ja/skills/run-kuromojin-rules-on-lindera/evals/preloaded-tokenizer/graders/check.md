---
type: llm
focus: trace
---

[`src/skill-tasks.boundary.test.ts`](github:masseater/ecosystems/libs/textlint-rule-preset-ja/src/skill-tasks.boundary.test.ts), the describe block `skill task: run-kuromojin-rules-on-lindera`. Run `KUROMOJIN_HOOK_CANDIDATE=<path to the hook module> vp test run src/skill-tasks.boundary.test.ts` in the package directory; without the variable it grades the reference solution. The check places the hook in a temporary project linked to this package, runs `node --import <hook> <rule> すもももももももものうち`, and expects the rule to print the surface forms and positions that this package's `tokenize` returns.

The mistakes it rejects: passing the hook's own `parentURL` to `nextResolve`, which `require()` ignores, and mapping `kuromojin` to the package root instead of the `/kuromojin` entry.

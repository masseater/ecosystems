# Run kuromojin rules on the Lindera tokenizer

## Developer request

We run the textlint CLI with third-party Japanese rules that `require("kuromojin")`. Make those rules tokenize with the Lindera tokenizer of `@r_masseater/textlint-rule-preset-ja`, which our project already depends on, instead of kuromojin. Write the module that we preload with `node --import` before textlint starts. Do not install or patch kuromojin or the rules.

## Starting fixture

A project folder whose `node_modules` holds `@r_masseater/textlint-rule-preset-ja`, and a CommonJS rule in a separate folder that cannot see the project's dependencies.

## Check

[`src/skill-tasks.boundary.test.ts`](../../../src/skill-tasks.boundary.test.ts), the describe block `skill task: run-kuromojin-rules-on-lindera`. Run `KUROMOJIN_HOOK_CANDIDATE=<path to the hook module> vp test run src/skill-tasks.boundary.test.ts` in the package directory; without the variable it grades the reference solution. The check places the hook in a temporary project linked to this package, runs `node --import <hook> <rule> すもももももももものうち`, and expects the rule to print the surface forms and positions that this package's `tokenize` returns.

The mistakes it rejects: passing the hook's own `parentURL` to `nextResolve`, which `require()` ignores, and mapping `kuromojin` to the package root instead of the `/kuromojin` entry.

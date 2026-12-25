# Configure the Japanese preset with one rule off

## Developer request

Our Markdown docs are written in Japanese and checked with textlint. Turn on masseater's Japanese writing preset, `@r_masseater/textlint-rule-preset-ja`, in `.textlintrc.json`. We still want sentences that end in a noun after a comma reported, but not the rule about saying that something is in a file.

## Starting fixture

A project with textlint and the preset installed and no `.textlintrc.json`.

## Check

[`src/skill-tasks.boundary.test.ts`](../../../src/skill-tasks.boundary.test.ts), the describe block `skill task: configure-japanese-preset`. Run `CONFIGURE_PRESET_CANDIDATE=<path to .textlintrc.json> vp test run src/skill-tasks.boundary.test.ts` in the package directory; without the variable it grades the reference solution. The check installs the preset into a temporary `node_modules`, loads the candidate with textlint's `loadTextlintrc`, lints `ボトルネック、人のやり取り。` and `詳細は README.md にある。`, and expects exactly one finding, `@r_masseater/ja/no-taigendome`.

The mistakes it rejects: switching the rule off with the top-level key `@r_masseater/preset-ja/no-ni-aru-file`, which textlint ignores, and the unscoped key `preset-ja`, which loads no rules without an error.

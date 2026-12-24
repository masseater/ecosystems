# @r_masseater/quorvane

This workspace turns Effect Schema definitions into a format that agents write as narrowed TypeScript. A draft is parsed with `oxc-parser` and read from the syntax tree, never executed. `src/draft` denies every form it does not know, so allow a new one only as a static value.

- The same check runs in the CLI and in the Oxlint JS plugin of `lintPluginOf`. Oxlint honours disable comments, so the CLI is the gate and reports those comments itself.
- `./cli` is an entry of its own, because only it loads `@r_masseater/node-repo`. Import nothing from `src/cli` elsewhere.
- A language is a `Language`: its calls with their `Schema.Struct`, the calls a file may export, rules on the decoded value and outputs. A call whose struct has a `_tag` field gets the call's name as its tag, so one schema can be a union of calls.
- A rule sees one draft. For a rule over several drafts, check each of them and turn the paths into lines with the `positionOf` that `checkDraft` returns.
- Without the guide of `guideOf`, models wrote imports and field names the format does not have (`const` declarations, `labels`, `body`) and needed two to four rounds. With it, 6 of 6 drafts were clean on the first try for both a small and a mid-sized Claude model.

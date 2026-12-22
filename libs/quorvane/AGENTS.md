# @r_masseater/quorvane

This workspace turns Effect Schema definitions into a format that agents write as narrowed TypeScript. A draft is parsed with `oxc-parser` and read from the syntax tree, never executed. `src/draft` denies every form it does not know, so allow a new one only as a static value. The name is provisional and the package stays private until the owner names it.

- The same check runs in the CLI and in the Oxlint JS plugin of `lintPluginOf`. Oxlint honours disable comments, so the CLI is the gate and reports those comments itself.
- A language is a `Language`: its calls with their `Schema.Struct`, the root call, rules on the decoded root and outputs. `libs/swipe-cards` is the first one.
- To move `@r_masseater/tako` here, make each figure part a call (`flow`, `bars`, `tree`) with a struct, and generate the Typst source from the decoded root as one output. Typst content blocks become strings, so markup inside a text needs a field of its own. The `picture` of the annotated part is free Typst drawing and has no record form yet.
- Without the guide of `guideOf`, models wrote imports and field names the format does not have (`const` declarations, `labels`, `body`) and needed two to four rounds. With it, 6 of 6 drafts were clean on the first try for both a small and a mid-sized Claude model.

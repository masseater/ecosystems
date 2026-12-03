# @r_masseater/cc-effect-hooks

This workspace lets a Claude Code plugin define its hooks with Effect and generates the plugin's `plugin.json` and hooks file from the same definitions.

- The Claude Agent SDK's types are the reference for every hook event, input and answer. The type tests next to the schemas fail when an SDK update adds or changes one; update the schemas to match, never the tests.
- Take ideas from cc-hooks-ts only; do not copy its code or depend on it. (owner)
- Keep the Agent SDK an optional peer used only for types: it installs a Claude Code binary, and a plugin's hooks must stay quick to install.
- The schemas drop fields they do not know, so a hook keeps working when Claude Code sends a new field before this package knows it.

# @r_masseater/agent-effect-plugins

This workspace lets an agent plugin define its hooks with Effect once and generates each agent's plugin manifest and hooks file from the same definitions. The targets are Claude Code and Antigravity.

- Claude Code's hook model is the internal one: hooks are written against the Claude Agent SDK's events, inputs and answers, and `runHook` translates Antigravity's input and answer to and from it at run time.
- The Claude Agent SDK's types are the reference for every Claude Code hook event, input and answer. The type tests next to the schemas fail when an SDK update adds or changes one; update the schemas to match, never the tests.
- Antigravity's manifest follows `https://antigravity.google/schemas/v1/plugin.json`, and its hooks file and hook input and answer follow https://antigravity.google/docs/hooks. Keep its schemas in `src/entities/antigravity`, apart from Claude Code's in `src/entities/claude`.
- Take ideas from cc-hooks-ts only; do not copy its code or depend on it. (owner)
- Keep the Agent SDK an optional peer used only for types: it installs a Claude Code binary, and a plugin's hooks must stay quick to install.
- The schemas drop fields they do not know, so a hook keeps working when an agent sends a new field before this package knows it.

# @r_masseater/kestrion

This workspace ports the Node.js package ecosystem to Effect. It wraps the official readers of npm (`@npmcli/package-json`), pnpm (the `@pnpm/*` packages) and Node.js (`node:module`), and holds the package.json Schema and the helpers that read its fields. Every reader of package.json or pnpm files in this repository goes through it.

- Never parse a file here. Call the reader the file's own tool ships, and turn its result into Effect values: a Schema for the decoded value, a tagged error for a failure and `Option` for a missing file.
- Keep one entry per upstream: `./npm`, `./pnpm` and `./node`. Each upstream package is an optional peer dependency used only by its entry, so the main entry installs without them. Keep `effect` a peer dependency.
- Do not expose an upstream package's types in a public signature. Expose the Schema type instead, so the declarations work without the upstream's types.
- Do not add a field, reader or helper that nothing in this repository uses. Add it with the code that needs it.
- Do not put a policy of one tool here. The functions describe what npm, pnpm and Node.js define, and the tool that applies a rule keeps the rule.

# @masseater.dev/lint-host

Runs a linter written in Rust from Node.js.

It builds the napi addon with cargo and loads it for the current platform, reads the linter's
section of `vite.config.ts` and the files git tracks, resolves rule settings such as
`"warn"` or `["error", { ... }]`, and passes the current trace to the addon.

```ts
import { callAddon, loadAddon, runCli } from "@masseater.dev/lint-host";

const addon = loadAddon({
  packageName: "@scope/my-linter",
  binary: "my-linter",
  from: import.meta.url,
  isAddon: (value): value is MyAddon => typeof value === "object" && value !== null,
  failWith: (message) => (cause) => new Error(`${message}: ${String(cause)}`),
});
```

The `build-addon` command builds the addon of the workspace it runs in, named after its directory, and
`addonTasks` from `@r_masseater/msch/addon-tasks` declares the `cargo`, `cargo-test`, `native` and `build` tasks around it from the crate name, and `ADDON_TEST` is the `test` task that runs the addon tests after `cargo-test`.
Each workspace writes its own `test` task in its `vite.config.ts`, so that msch sees it and runs it in CI.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@masseater.dev/lint-host": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

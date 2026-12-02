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

`buildAddon` builds the addon from `bin/build-native.ts`, and `addonTasks` from
`@masseater.dev/lint-host/vite` declares the `cargo`, `cargo-test`, `native` and `build` tasks around it from the crate name, and `addonTest` builds the `test` task that runs the addon tests after `cargo-test`. Keep `test` a literal key in the workspace's `vite.config.ts`, because the root reads that file without running it to find the tests `ci` runs.
Each workspace writes its own `test` task in its `vite.config.ts`, so that msch sees it and runs it in CI.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@masseater.dev/lint-host": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

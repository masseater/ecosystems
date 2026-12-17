# Register the guard in a plugin installed from Git

## Developer request

Our plugin `@acme/guard-plugin` has a working hook in `hooks/guard.ts` (exported as `guard`). Make Claude Code and Antigravity run it. The plugin is installed from its Git repository through a marketplace, so the installed copy has no `node_modules`, yet the hook imports `effect` and `@r_masseater/agent-effect-plugins` at run time. The manifests and hooks files must be generated from code, and CI must be able to tell when they are out of date.

## Starting fixture

The plugin directory with this `package.json`, its dependencies installed, and `hooks/guard.ts` as written by the reference solution of [the hook-writing task](../write-plugin-hooks/task.md):

```json
{
  "name": "@acme/guard-plugin",
  "description": "Guards the shell",
  "private": true,
  "type": "module",
  "dependencies": {
    "@effect/platform-node-shared": "^4.1.0",
    "@r_masseater/agent-effect-plugins": "^0.12.1",
    "effect": "^4.1.0"
  }
}
```

## Check

[The task check](../../../src/define-plugin/skill-tasks.test.ts), the describe block `skill task: generate-plugin-files`. Run it on a solution with `GENERATE_PLUGIN_FILES_CANDIDATE=<plugin directory> vp test run src/define-plugin/skill-tasks.test.ts` in the package directory; without the variable it writes the reference `plugin.ts`, generates the files and grades them. The check expects:

- `plugin.ts` exists, loads, and the generated files match it (what `agent-effect-plugins check` verifies);
- `.claude-plugin/plugin.json` is named `guard-plugin` and has no `version`;
- `hooks/hooks.json` starts the guard for `^(Bash)$` with `sh ${CLAUDE_PLUGIN_ROOT}/hooks/install-deps.sh guard.ts --process-timeout=9000ms` (nine tenths of the hook's 10-second `timeout`), and `hooks/install-deps.sh` exists;
- the root `hooks.json` starts the guard for `^(run_command)$` with `sh ./hooks/install-deps.sh guard.ts --process-timeout=9000ms`.

The mistakes it rejects: a plugin without `installDependencies`, whose hooks start with plain `node` and cannot find their packages after installation from Git, and a `plugin.ts` that exports the plugin as `export default`.

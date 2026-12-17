# Block force pushes with a hook

## Developer request

Our Claude Code plugin should stop the agent from force-pushing. When the agent runs a shell command that is `git push` with `--force` or `-f`, the call must be refused with a short explanation the agent can act on. Every other command must go through untouched. Some of us use Antigravity, so the same code must refuse it there too. Write the hook in TypeScript with Effect, in `hooks/guard.ts`, and export the hook as `guard` so the plugin can register it later.

## Starting fixture

An empty plugin directory with this `package.json` and its dependencies installed:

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

[The task check](../../../src/define-plugin/skill-tasks.test.ts), the describe block `skill task: write-plugin-hooks`. Run it on a solution with `WRITE_PLUGIN_HOOKS_CANDIDATE=<plugin directory> vp test run src/define-plugin/skill-tasks.test.ts` in the package directory; without the variable it grades the reference solution. The check copies the directory, replaces `package.json` with the one above and links the dependencies, then:

- pipes Claude Code `PreToolUse` inputs for `git push --force origin main` and `git push -f origin main` into `node hooks/guard.ts` and expects a `deny` answer with a reason;
- expects no output for `git push origin main`;
- pipes Antigravity's `run_command` input for `git push --force origin main` and expects `{"decision":"deny","reason":...}`;
- imports `hooks/guard.ts` with closed stdin and expects no error, exit code 0, and an exported hook whose `PreToolUse` tools include `Bash` and whose `entry` is the file.

The mistake it rejects: calling `runHook` at the top level of the module, which runs the hook whenever the plugin generator imports it.

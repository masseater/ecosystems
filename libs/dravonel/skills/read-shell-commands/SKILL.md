---
name: read-shell-commands
description: Use when TypeScript code must decide something from the text of a shell command, such as a Claude Code or Antigravity hook that denies a Bash command, a check that reads the commands of package.json scripts or GitHub Actions steps, or a tool that counts which programs a session ran, and must not be fooled by quotes, pipes, sudo, env, xargs, find -exec, sh -c, command substitution or variables. Covers launchesIn from @r_masseater/dravonel, what program, args, words and redirects hold, and matching them.
---

# read-shell-commands

`launchesIn(text)` reads a shell command line with a real parser and returns one item for each program that the line would start, in the order they appear. Never look for a program with a regular expression or by splitting the text.

## Setup

```sh
vp add @r_masseater/dravonel @r_masseater/quinvaro effect unbash
```

```ts
import { launchesIn } from "@r_masseater/dravonel";

export const forcesPush = (command: string): boolean =>
  launchesIn(command).some(
    ({ program, args }) =>
      program === "git" && args.includes("push") && args.some((arg) => arg.startsWith("--force")),
  );
```

`forcesPush` is `true` for `cd app && env GIT_TRACE=1 git push --force`, and `false` for `echo "git push --force"`.

## Core Patterns

### Read what a launch holds

| Field       | Holds                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `program`   | The name of the program without its directory, after wrappers such as `sudo`, `env`, `timeout` and `xargs`. `""` for a line that starts nothing, such as `FOO=1` or `command -v rm`. |
| `args`      | The words after the program, without quotes, with each variable that the line assigned earlier replaced by the value it has there.                                                   |
| `words`     | Every word of the command, including leading assignments (`FOO=1`) and the wrapper.                                                                                                  |
| `redirects` | The files the command writes to with `>`, `>>`, `>\|`, `&>`, `&>>` or `>& file`.                                                                                                     |

### Rely on what it already follows

- `find d -delete` adds a launch of `rm d`, and `find d -exec rm {} +` adds `rm d`.
- `ls | xargs rm` gives `xargs` and its program the words that arrive through the pipe.
- `bash -c "…"`, `eval "…"`, `trap "…" EXIT`, `su -c "…"`, `flock lock -c "…"` and `env -S "…"` add the launches of the inner script.
- A shell without a script adds the launches of the here-document, the here-string or the output of `echo`, `printf` and `cat` that reaches it, as in `echo "rm a" | bash`.
- Command substitutions, groups, loops, functions and process substitutions are read too.

### Expect what it cannot know

A word whose value depends on running the line keeps its source text. `rm $UNSET`, `rm {a,b}`, `rm ~/a`, `rm ${LIST[0]}` and `rm $1` hold `$UNSET`, `{a,b}`, `~/a`, `${LIST[0]}` and `$1`. A program named by a substitution, as in `$(echo rm) a`, and a script from another program or a file, as in `curl … | sh`, are not found. A guard that must be sure denies such a line.

### Check what a line writes

Read `redirects` together with `args`, because `tee file` and `cp a file` write without a redirection.

## Common Mistakes

### Critical: Matching the text of the command

```ts
export const removes = (command: string): boolean => /\brm\b/u.test(command);
```

This is `true` for `echo rm` and `git commit -m "rm unused files"`, and `false` for `find . -delete`. Ask `launchesIn(command).some(({ program }) => program === "rm")` instead.

### HIGH: Reading the first word as the program

`words[0]` is `sudo` for `sudo rm a` and `FOO=1` for `FOO=1 rm a`. Read `program`.

## Completion

- Test the code with the program behind `sudo`, inside `sh -c`, and inside quotes as a plain argument.

## 出典

- [launchesIn](../../src/read-launches/index.ts) and [its tests](../../src/read-launches/read-launches.test.ts)
- [the wrappers](../../src/read-launches/launch.ts)
- [the rules of dravonel](../../AGENTS.md)
- [the task check](../../tests/skills/read-shell-commands/task.md)

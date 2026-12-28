---
name: read-shell-commands
description: Use when TypeScript code must decide something from the text of a shell command, such as a Claude Code or Antigravity hook that denies a Bash command, a check that reads the commands of package.json scripts or GitHub Actions steps, or a tool that counts which programs a session ran, and must not be fooled by quotes, pipes, sudo, env, xargs, find -exec, sh -c, command substitution or variables. Covers launchesIn from @r_masseater/dravonel, what program, args, words, redirects and written hold, and matching them.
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
| `args`      | The words after the program, without quotes, with each variable, array element and `{a,b}` written out as the shell would.                                                           |
| `words`     | Every word of the command, including leading assignments (`FOO=1`) and the wrapper.                                                                                                  |
| `redirects` | The files the command writes to with `>`, `>>`, `>\|`, `&>`, `&>>` or `>& file`.                                                                                                     |
| `written`   | The files the command writes, changes or removes, by redirection or through its arguments, named from the directory the line started in.                                             |

### Rely on what it already follows

- `find d -delete` adds a launch of `rm d`, and `find d -exec rm {} +` adds `rm d`.
- `ls | xargs rm` gives `xargs` and its program the words that arrive through the pipe.
- `bash -c "…"`, `eval "…"`, `trap "…" EXIT`, `su -c "…"`, `flock lock -c "…"` and `env -S "…"` add the launches of the inner script.
- A shell without a script adds the launches of the here-document, the here-string or the output of `echo`, `printf`, `cat` and `tee` that reaches it, as in `echo "rm a" | bash`, `bash < <(echo rm a)` and `source <(echo rm a)`.
- `$1` and `"$@"` in the script of `sh -c script _ a b` are the words after the script.
- Command substitutions, groups, functions and process substitutions are read too. A substitution that only prints, as in `$(echo rm) a`, is replaced by its text.
- `cd d` and `pushd d` move the directory that `written` is named from, until the subshell ends.
- `for f in a b; do rm $f; done` gives one launch for each word, `rm a` and `rm b`. When a line would repeat its loops more than 256 times, the inner ones are read once and keep `$f`.
- `${DIR:-build}` is `build` unless the line sets `DIR`.

### Expect what it cannot know

A word whose value depends on running the line keeps its source text. `rm $UNSET`, `rm $(date)`, `rm ~/a`, `rm *.log`, `rm ${NAME%.log}` and the `$1` of a function hold exactly that text. Of `if`, `&&` and `||` every branch counts as run, so after `false && P=b` the value of `P` is `b`. A script from another program or a file, as in `curl … | sh`, is not read. A guard that must be sure denies a line whose `program` or `args` still hold a `$`.

### Check what a line writes

Read `written`. It holds the redirections and the files that `rm`, `mv`, `cp`, `ln`, `install`, `tee`, `dd`, `truncate`, `chmod`, `sed -i`, `perl -i`, `curl -o` and similar programs change, so `cp a b` holds `b` and not `a`, and `sed -n 1p a` holds nothing. `cd d && rm a` holds `d/a`. A copy into a directory also holds the file inside it, because the line does not tell whether the target is a directory: `cp x/a d` holds `d` and `d/a`. Git and scripts in other languages are not covered; read their `args`.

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

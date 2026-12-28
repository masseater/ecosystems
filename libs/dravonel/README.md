# @r_masseater/dravonel

Reads a shell command line and lists every program that it would start.

A guard that compares the text of a command with `rm` misses `sudo rm`, `find . -delete` and `sh -c 'rm -rf .'`, and stops `echo rm`. This package reads the syntax tree instead, and follows the ways in which one command starts another.

```sh
vp add @r_masseater/dravonel @r_masseater/quinvaro effect unbash
```

```ts
import { launchesIn } from "@r_masseater/dravonel";

const removes = (command: string): boolean =>
  launchesIn(command).some(({ program }) => program === "rm");

removes("find build -name '*.map' -delete");
removes("ls | xargs sudo rm");
removes("echo rm");
```

The first two calls return `true` and the last returns `false`.

## Core Concepts

- **Launch**: one program that the line would start: its name without the directory, its arguments, all of its words and the files it writes, changes or removes, by redirection or through its arguments.
- **Wrapper**: a program that only starts another one, such as `sudo`, `env`, `nice`, `timeout` or `xargs`. The launch names the program behind it.

A launch with an empty `program` is a line that starts nothing, such as `FOO=1` or `> file`. A line that ends too early is read as far as it goes.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/dravonel": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)

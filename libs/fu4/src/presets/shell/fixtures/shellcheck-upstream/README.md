# ShellCheck unit-test scripts

The `.in` scripts in this directory come from the unit tests in the source of [ShellCheck](https://github.com/koalaman/shellcheck) v0.12.0 (commit 5e068a5700cfc7e21db525029ec393626d36fbd4), and each `.out` file is ShellCheck 0.12.0's output for its script. They are licensed under the GNU General Public License v3.0 in [LICENSE](LICENSE), not under the MIT license of this package, and are not included in the published package.

The scripts are those that the `prop_` tests of `checkPipePitfalls`, `checkSingleQuotedVariables`, `checkSpacefulnessCfg`, `checkMultipleAppends`, `checkRedirectedNowhere` and `checkMaskedReturns` pass to `verify` or `verifyNot`, in the order of `src/ShellCheck/Analytics.hs` and then `src/ShellCheck/Checks/Commands.hs`, numbered from 0495. Three kinds are left out: scripts with a shebang and bats tests, because actionlint runs every script as bash; `declare foo$n=$1`, which tree-sitter-bash splits inside the word; and `declare x=${ false; }`, because tree-sitter-bash does not parse bash 5.3's `${ cmd; }`.

## Recording

Clone ShellCheck at `v0.12.0`, copy `src/ShellCheck/Analytics.hs` and `src/ShellCheck/Checks/Commands.hs` beside the two scripts below, and run `node extract.mjs <this directory>` and then `node record.mjs <shellcheck 0.12.0> <this directory>`. `record.mjs` also records `../shellcheck/`, the scripts of real workflows, with `node record.mjs <shellcheck 0.12.0> ../shellcheck`.

`record.mjs` runs ShellCheck as actionlint runs it: the script after `set -eo pipefail`, with `--norc -f json -x --shell bash -e SC1091,SC2194,SC2050,SC2153,SC2154,SC2157,SC2043`, the first line taken off the line numbers and the final period taken off the messages. In `../shellcheck/`, `0442.in`, `0458.in` and `0466.in` come from steps that ran without the `set` line, so they are recorded without it.

`extract.mjs`:

```js
import fs from "node:fs";
const [dir] = process.argv.slice(2);
const CHECKS = new Set(["checkPipePitfalls", "checkSingleQuotedVariables", "checkSpacefulnessCfg", "checkMultipleAppends", "checkRedirectedNowhere", "checkMaskedReturns"]);
const SKIPPED = new Set(["declare foo$n=$1", "declare x=${ false; }"]);
const PROP = /^prop_\w+\s*=\s*(?:verify|verifyNot|verifyTree|verifyNotTree)\s+\(?(\w+)(?:\s+"[^"]*"\))?\s+"((?:[^"\\]|\\.)*)"/gm;
const unescape = (text) =>
  text.replace(/\\(x[0-9a-fA-F]+|\d+|[ntr"\\'&]|\n\s*\\)/g, (_, escape) => {
    if (escape.startsWith("x")) return String.fromCodePoint(parseInt(escape.slice(1), 16));
    if (/^\d+$/.test(escape)) return String.fromCodePoint(Number(escape));
    return { n: "\n", t: "\t", r: "\r", '"': '"', "\\": "\\", "'": "'", "&": "" }[escape] ?? "";
  });
const scripts = [];
for (const file of ["Analytics.hs", "Commands.hs"]) {
  for (const [, check, raw] of fs.readFileSync(file, "utf8").matchAll(PROP)) {
    const script = unescape(raw);
    if (!CHECKS.has(check) || script.startsWith("#!") || script.startsWith("@test") || SKIPPED.has(script) || scripts.includes(script)) continue;
    scripts.push(script);
  }
}
for (const file of fs.readdirSync(dir).filter((name) => /^\d{4}\.(in|out)$/.test(name))) fs.rmSync(`${dir}/${file}`);
scripts.forEach((script, index) => fs.writeFileSync(`${dir}/${String(495 + index).padStart(4, "0")}.in`, script));
```

`record.mjs`:

```js
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const [shellcheck, dir] = process.argv.slice(2);
const BARE = new Set(["0442.in", "0458.in", "0466.in"]);
const ARGS = ["--norc", "-f", "json", "-x", "--shell", "bash", "-e", "SC1091,SC2194,SC2050,SC2153,SC2154,SC2157,SC2043", "-"];
for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".in"))) {
  const source = fs.readFileSync(path.join(dir, file), "utf8");
  const bare = BARE.has(file) && path.basename(dir) === "shellcheck";
  const input = bare ? `${source}\n` : `set -eo pipefail\n${source}\n`;
  let output;
  try {
    output = execFileSync(shellcheck, ARGS, { input, encoding: "utf8" });
  } catch (error) {
    output = error.stdout;
  }
  const lines = JSON.parse(output || "[]").map(
    (each) => `SC${each.code}:${each.level}:${each.line - (bare ? 0 : 1)}:${each.column}: ${each.message.replace(/\.$/, "")}\n`,
  );
  fs.writeFileSync(path.join(dir, file.replace(/\.in$/, ".out")), lines.join(""));
}
```

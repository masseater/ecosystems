import { Array as Arr, pipe } from "effect";
import { expect, it } from "vite-plus/test";

import { launchesIn } from "./index.ts";

const wordsOf = (command: string): readonly (readonly string[])[] =>
  pipe(
    launchesIn(command),
    Arr.map(({ words }) => words),
  );

const programsOf = (command: string): readonly string[] =>
  pipe(
    launchesIn(command),
    Arr.map(({ program }) => program),
  );

const targetsOf = (command: string): readonly string[] =>
  pipe(
    launchesIn(command),
    Arr.flatMap(({ redirects }) => redirects),
  );

it("each command of a list, a pipe and an and-or chain is its own command", () => {
  expect(wordsOf("echo a; ls -l | grep x && rm y || cp a b")).toStrictEqual([
    ["echo", "a"],
    ["ls", "-l"],
    ["grep", "x"],
    ["rm", "y"],
    ["cp", "a", "b"],
  ]);
});

it("quotes are removed and the program name drops its directory", () => {
  expect(wordsOf(`'/bin/rm' "a b" c\\ d`)).toStrictEqual([["/bin/rm", "a b", "c d"]]);
  expect(programsOf("/bin/rm a")).toStrictEqual(["rm"]);
});

it("a wrapper hides neither the program nor its operands", () => {
  const wrapped = [
    "sudo rm a",
    "sudo -u root rm a",
    "env FOO=1 rm a",
    "env -u HOME rm a",
    "command rm a",
    "nice -n 5 rm a",
    "timeout 5 rm a",
    "timeout -s KILL 5 rm a",
    "nohup rm a",
    "time rm a",
    "FOO=1 rm a",
  ];

  expect(pipe(wrapped, Arr.map(programsOf))).toStrictEqual(
    pipe(
      wrapped,
      Arr.map(() => ["rm"]),
    ),
  );
});

it("a script given to a shell is read as commands, to any depth", () => {
  expect(programsOf(`bash -c "rm a; ls"`)).toStrictEqual(["bash", "rm", "ls"]);
  expect(programsOf(`sh -lc 'env rm a'`)).toStrictEqual(["sh", "rm"]);
  expect(programsOf(`bash -c "bash -c 'bash -c \\"rm a\\"'"`)).toStrictEqual([
    "bash",
    "bash",
    "bash",
    "rm",
  ]);
  expect(programsOf(`eval "rm a"`)).toStrictEqual(["eval", "rm"]);
});

it("commands inside substitutions, groups, loops and functions are found", () => {
  expect(programsOf("echo $(rm a)")).toStrictEqual(["echo", "rm"]);
  expect(programsOf("echo `rm a`")).toStrictEqual(["echo", "rm"]);
  expect(programsOf(`echo "x $(rm a) y"`)).toStrictEqual(["echo", "rm"]);
  expect(programsOf("(rm a)")).toStrictEqual(["rm"]);
  expect(programsOf("{ rm a; }")).toStrictEqual(["rm"]);
  expect(programsOf("for f in a b; do rm $f; done")).toStrictEqual(["rm"]);
  expect(programsOf("if true; then rm a; fi")).toStrictEqual(["true", "rm"]);
  expect(programsOf("f() { rm a; }; f")).toStrictEqual(["rm", "f"]);
  expect(programsOf("cat <(rm a)")).toStrictEqual(["cat", "rm"]);
});

it("find hands its matches to the commands it runs and removes with -delete", () => {
  expect(wordsOf("find d -name x -delete")).toContainEqual(["rm", "d"]);
  expect(wordsOf("find d -exec rm {} ;")).toContainEqual(["rm", "d"]);
  expect(wordsOf("find d -exec rm {} +")).toContainEqual(["rm", "d"]);
  expect(wordsOf("find -path p/x -delete")).toContainEqual(["rm", ".", "p/x"]);
});

it("xargs runs the program it names on the words that arrive through the pipe", () => {
  expect(wordsOf("echo a b | xargs rm")).toContainEqual(["xargs", "rm", "echo", "a", "b"]);
  expect(wordsOf("ls | grep x | xargs -I{} rm {}")).toContainEqual([
    "xargs",
    "-I{}",
    "rm",
    "{}",
    "ls",
    "grep",
    "x",
  ]);
});

it("a variable assigned earlier is replaced by its value", () => {
  expect(wordsOf("P=a/b; rm $P")).toContainEqual(["rm", "a/b"]);
  expect(wordsOf(`P=a/b; rm \${P}/c`)).toContainEqual(["rm", "a/b/c"]);
  expect(wordsOf(`P=a/b; rm "$P"`)).toContainEqual(["rm", "a/b"]);
  expect(wordsOf("rm $UNSET")).toStrictEqual([["rm", "$UNSET"]]);
});

it("an assignment is written as name=value without its quotes", () => {
  expect(wordsOf("FOO='a b' rm x")).toStrictEqual([["FOO=a b", "rm", "x"]]);
  expect(wordsOf(`env FOO="1" rm x`)).toStrictEqual([["env", "FOO=1", "rm", "x"]]);
});

it("a variable reaches the script of a shell that runs under it", () => {
  expect(wordsOf("T=a/b bash -c 'rm $T'")).toContainEqual(["rm", "a/b"]);
  expect(wordsOf("T=a/b; bash -c 'rm $T'")).toContainEqual(["rm", "a/b"]);
});

it("only a write redirection names a target", () => {
  expect(targetsOf("echo x > a >> b")).toStrictEqual(["a", "b"]);
  expect(targetsOf("echo x &> a")).toStrictEqual(["a"]);
  expect(targetsOf("cat < a 2>&1")).toStrictEqual([]);
  expect(targetsOf("{ echo x; } > a")).toStrictEqual(["a"]);
});

it("an incomplete command is read as far as it goes", () => {
  expect(programsOf("rm a; echo 'unterminated")).toContain("rm");
});

it("the arguments start after the program that a wrapper runs", () => {
  expect(launchesIn("FOO=1 sudo -u root /bin/rm -rf a > log")).toStrictEqual([
    {
      program: "rm",
      args: ["-rf", "a"],
      words: ["FOO=1", "sudo", "-u", "root", "/bin/rm", "-rf", "a"],
      redirects: ["log"],
    },
  ]);
});

it("an assignment or a redirection alone starts no program", () => {
  expect(programsOf("FOO=1")).toStrictEqual([""]);
  expect(programsOf("> a")).toStrictEqual([""]);
});

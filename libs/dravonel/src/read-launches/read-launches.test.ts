import { Array as Arr, pipe } from "effect";
import { expect, it } from "vite-plus/test";

import { launchesIn } from "./index.ts";

/** @hime5 dravonel.test.many */
const MANY = 100;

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
  expect(programsOf("while read f; do rm $f; done")).toStrictEqual(["read", "rm"]);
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
      written: ["log", "a"],
    },
  ]);
});

it("an assignment or a redirection alone starts no program", () => {
  expect(programsOf("FOO=1")).toStrictEqual([""]);
  expect(programsOf("> a")).toStrictEqual([""]);
});

it("options written together or with their value elsewhere do not hide the program", () => {
  const wrapped = [
    "FOO+=1 rm a",
    "A[0]=1 rm a",
    "env foo-bar=1 rm a",
    "env -vu HOME rm a",
    "env - FOO=1 rm a",
    "env -u HOME - rm a",
    "setpriv --pdeathsig TERM --securebits +noroot rm a",
    "unshare --map-user 0 --propagation private rm a",
    "sudo -nu root rm a",
    "sudo --user root rm a",
    "timeout -vs KILL 5 rm a",
    "stdbuf --output L rm a",
    "setsid -w rm a",
    "flock -w 1 lock rm a",
    "ionice -c 3 rm a",
    "xargs -0n 1 rm a",
    "xargs -L1 rm a",
  ];

  expect(pipe(wrapped, Arr.map(programsOf))).toStrictEqual(
    pipe(
      wrapped,
      Arr.map(() => ["rm"]),
    ),
  );
});

it("a wrapper that is given a script runs its commands", () => {
  expect(wordsOf("env -S 'rm a' 'b c'")).toContainEqual(["rm", "a", "b c"]);
  expect(wordsOf("flock lock -c 'rm a'")).toContainEqual(["rm", "a"]);
  expect(wordsOf("runuser -u root -- rm 'a b'")).toContainEqual(["rm", "a b"]);
  expect(wordsOf("runuser --command='rm a' root")).toContainEqual(["rm", "a"]);
  expect(wordsOf("su root --command 'rm a'")).toContainEqual(["rm", "a"]);
});

it("asking where a program is does not start it", () => {
  expect(programsOf("command -v rm")).toStrictEqual([""]);
});

it("a shell reads its script after its other options", () => {
  const given = ["bash -c -e 'rm a'", "bash -c -- 'rm a'", "bash -o errexit -c 'rm a'"];

  expect(pipe(given, Arr.map(programsOf))).toStrictEqual(
    pipe(
      given,
      Arr.map(() => ["bash", "rm"]),
    ),
  );
  expect(programsOf("eval -- 'rm a'")).toStrictEqual(["eval", "rm"]);
  expect(programsOf("trap 'rm a' EXIT")).toStrictEqual(["trap", "rm"]);
});

it("a shell without a script runs the text that reaches its standard input", () => {
  const fed = [
    "bash <<'EOF'\nrm a\nEOF",
    "bash -s <<EOF\nrm a\nEOF",
    "bash <<< 'rm a'",
    "echo 'rm a' | bash",
    "echo 'rm a' | cat | bash -",
    "echo 'rm a' | bash /dev/stdin",
    "bash /dev/fd/0 x <<< 'rm a'",
    "source /dev/stdin <<< 'rm a'",
    String.raw`printf 'rm %s\n' a | sh`,
    "cat <<'EOF' | bash\nrm a\nEOF",
    "bash < <(echo rm a)",
    "bash <(echo rm a)",
    "source <(echo rm a)",
    "echo 'rm a' | tee log | bash",
    "{ cd x; echo rm a; } | bash",
    "echo 'rm a' | { bash; }",
  ];

  expect(
    pipe(
      fed,
      Arr.filter((command) => !Arr.contains(programsOf(command), "rm")),
    ),
  ).toStrictEqual([]);
  expect(programsOf("echo 'rm a' | bash build.sh")).toStrictEqual(["echo", "bash"]);
});

it("a variable has the value it was given last before the command", () => {
  expect(wordsOf("P=a; rm $P; P=b")).toContainEqual(["rm", "a"]);
  expect(wordsOf("P=a; P=$P/b; rm $P")).toContainEqual(["rm", "a/b"]);
  expect(wordsOf("P=a; P+=b; rm $P")).toContainEqual(["rm", "ab"]);
  expect(wordsOf("P=a; (P=b); rm $P")).toContainEqual(["rm", "a"]);
  expect(wordsOf("P=a; P=b & rm $P")).toContainEqual(["rm", "a"]);
  expect(wordsOf("P=a; P=b true; rm $P")).toContainEqual(["rm", "a"]);
});

it("a variable outside quotes is split into words", () => {
  expect(wordsOf("C='rm a'; $C b")).toContainEqual(["rm", "a", "b"]);
  expect(wordsOf("P='a b'; rm $P")).toContainEqual(["rm", "a", "b"]);
  expect(wordsOf(`P='a b'; rm "$P"`)).toContainEqual(["rm", "a b"]);
});

it("find is read after its leading options and inside longer words", () => {
  expect(wordsOf("find -L d -delete")).toContainEqual(["rm", "d"]);
  expect(wordsOf(`find d -exec rm "{}/x" ;`)).toContainEqual(["rm", "d/x"]);
});

it("both streams sent to a file name it as a target", () => {
  expect(targetsOf("echo x >& a")).toStrictEqual(["a"]);
  expect(targetsOf("echo x >&2")).toStrictEqual([]);
});

it("a loop starts its commands once for each word", () => {
  expect(wordsOf("for f in a 'b c'; do rm \"$f\"; done")).toStrictEqual([
    ["rm", "a"],
    ["rm", "b c"],
  ]);
  expect(wordsOf("for f in $(echo a b); do rm $f; done")).toContainEqual(["rm", "b"]);
  expect(wordsOf("for f; do rm $f; done")).toStrictEqual([["rm", "$f"]]);
});

it("loops inside loops stop being repeated when there are too many", () => {
  const letters = Arr.join(Arr.makeBy(MANY, String), " ");
  const nested = `for x in ${letters}; do for y in ${letters}; do rm $y; done; done`;

  expect(wordsOf(nested)).toHaveLength(MANY);
});

it("braces are written out as the shell does", () => {
  expect(wordsOf("rm {a,b{1..3}}/x")).toStrictEqual([["rm", "a/x", "b1/x", "b2/x", "b3/x"]]);
  expect(wordsOf("{rm,-f} {01..3..2} {c..a}")).toStrictEqual([
    ["rm", "-f", "01", "03", "c", "b", "a"],
  ]);
  expect(wordsOf(`rm {a} '{a,b}' {a\\,b} {1..1000000}`)).toStrictEqual([
    ["rm", "{a}", "{a,b}", "{a,b}", "{1..1000000}"],
  ]);
});

it("an array holds one word for each element", () => {
  expect(wordsOf(`P=(a "b c"); P+=(d); rm "\${P[@]}"`)).toContainEqual(["rm", "a", "b c", "d"]);
  expect(wordsOf(`P=(a b); rm $P \${P[1]}`)).toContainEqual(["rm", "a", "b"]);
});

it("the words after a script are its parameters", () => {
  expect(wordsOf(`bash -c 'rm $1 "$@"' _ a "b c"`)).toContainEqual(["rm", "a", "a", "b c"]);
  expect(wordsOf(`find d -exec sh -c 'rm "$1"' _ {} ;`)).toContainEqual(["rm", "d"]);
  expect(wordsOf("bash -c 'f() { rm $1; }; f' _ a")).toContainEqual(["rm", "$1"]);
});

it("a default stands in for a variable that the line does not set", () => {
  expect(wordsOf(`rm \${P:-a} \${P=b}`)).toStrictEqual([["rm", "a", "b"]]);
  expect(wordsOf(`P=x; rm \${P:-a} \${P:+c}`)).toContainEqual(["rm", "x", "c"]);
});

it("a substitution is replaced by the text that it prints", () => {
  expect(wordsOf("$(echo rm) $(printf '%s' a)")).toContainEqual(["rm", "a"]);
  expect(wordsOf("R=$(echo rm); $R a")).toContainEqual(["rm", "a"]);
  expect(wordsOf("rm $(date)")).toContainEqual(["rm", "$(date)"]);
  expect(wordsOf("D=$(date +%s -d now); rm $D-a b")).toContainEqual([
    "rm",
    "$(date +%s -d now)-a",
    "b",
  ]);
  expect(wordsOf("O='$(date) -f a'; rm $O")).toContainEqual(["rm", "$(date)", "-f", "a"]);
  expect(wordsOf("rm $(echo -n -- -f)")).toContainEqual(["rm", "--", "-f"]);
});

it("a variable that is read or unset loses the value it had", () => {
  expect(wordsOf("P=a; read P; rm $P")).toContainEqual(["rm", "$P"]);
  expect(wordsOf("P=a; unset P; rm $P")).toContainEqual(["rm", "$P"]);
});

const writtenIn = (command: string): readonly string[] =>
  pipe(
    launchesIn(command),
    Arr.flatMap(({ written }) => written),
  );

it("the files that a program changes through its arguments are written", () => {
  const changing = [
    "echo x > a",
    "rm -rf -- a",
    "tee -a a < b",
    "chmod -x a",
    "truncate -s 0 a",
    "mv a b",
    "mv b a",
    "cp -f b a",
    "cp --target-directory=a b",
    "cp -t a b",
    "install -m 644 b a",
    "ln -sf b a",
    "ln -s ../a",
    "dd if=b of=a",
    "sed -i s/x/y/ a",
    "sed -Ei.bak s/x/y/ a",
    "sed -i '' s/x/y/ a",
    "sed --in-place=.bak -e s/x/y/ a",
    "sed s/x/y/ a -i",
    "perl -pi -e s/x/y/ a",
    "perl -i.bak -pe s/x/y/ a",
    "curl -fsSo a https://example.com",
    "wget -O a https://example.com",
    "sort b -o a",
    "find a -delete",
    "echo a | xargs -I{} cp b {}",
  ];

  expect(
    pipe(
      changing,
      Arr.filter((command) => !Arr.contains(writtenIn(command), "a")),
    ),
  ).toStrictEqual([]);
});

it("the files that a program only reads are not written", () => {
  const reading = [
    "cat a",
    "cat a 2>&1",
    "cp a b",
    "cp -t b a",
    "install -m 755 a b",
    "ln -s a b",
    "dd if=a of=b",
    "sed -n 1,5p a",
    "sed -e s/i/y/ a",
    "sed -i s/a/b/ b",
    "perl -ne print a",
    "curl -d a https://example.com",
    "sort a",
    "echo 'rm a'",
  ];

  expect(
    pipe(
      reading,
      Arr.filter((command) => Arr.contains(writtenIn(command), "a")),
    ),
  ).toStrictEqual([]);
});

it("a copy also writes the file inside the directory it names", () => {
  expect(writtenIn("cp x/a b y")).toStrictEqual(["y", "y/a", "y/b"]);
  expect(writtenIn("mv x/a y")).toStrictEqual(["x/a", "y", "y/a"]);
});

it("a written file is named from the directory that the line started in", () => {
  expect(writtenIn("cd d && rm a")).toStrictEqual(["d/a"]);
  expect(writtenIn("cd -- d; cd e; echo x > a")).toStrictEqual(["d/e/a"]);
  expect(writtenIn("pushd d; rm /a ~/b")).toStrictEqual(["/a", "~/b"]);
  expect(writtenIn("(cd d); rm a")).toStrictEqual(["a"]);
  expect(writtenIn("(cd d && rm a)")).toStrictEqual(["d/a"]);
  expect(writtenIn("cd /d; bash -c 'cd e; rm a'")).toStrictEqual(["/d/e/a"]);
  expect(writtenIn("cd; rm a")).toStrictEqual(["~/a"]);
});

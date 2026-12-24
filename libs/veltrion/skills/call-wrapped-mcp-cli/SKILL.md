---
name: call-wrapped-mcp-cli
description: Use when a script, hook, CI job or agent runs a command-line executable made by @r_masseater/veltrion wrap to work with a remote MCP server, such as calling one of its tools from a shell script and checking whether it worked. Covers finding the tools and their input schemas, passing tool arguments as JSON, flags, stdin or raw text so each keeps its type, telling a failed tool call from a missing credential by exit code, reading resources and prompts, and copying the server's MCP Skills into a local directory with their digests checked. For creating the executable, use wrap-mcp-server instead.
---

# call-wrapped-mcp-cli

A wrapped CLI (called `portal-cli` below) holds one server URL and the names of its credential variables. Every invocation opens a new MCP session, runs one command and closes the session, so nothing carries over between two invocations.

## Setup

The credential variables must be set in the environment that runs the CLI. Check them without touching the network:

```sh
portal-cli auth
```

Each credential prints `Placeholder env var: NAME (present)` or `(missing)`. Any `(missing)` variable makes every other command exit with 2.

## Core Patterns

### Find the tool and its schema first

```sh
portal-cli tools              # every tool
portal-cli tools '^issue_'    # tools whose name matches a regular expression
portal-cli schema issue_get   # description, annotations, inputSchema, outputSchema as JSON
portal-cli issue_get --help   # the same for one tool
```

`tools` prints the server's instructions first, then `Also available:` (skills, resources, prompts or none), then one line per tool with an access column: `ro` when the server marks the tool read-only, `rw` when it marks it not destructive, and `destructive` otherwise, including when the server gives no hint. Treat `destructive` as a tool that may change or delete data.

### Pass arguments so each keeps its type

A call is `portal-cli <tool> [arguments]` or `portal-cli call <tool> [arguments]`. The arguments object is built in this order, later sources overwriting earlier keys:

1. each positional argument, which must be one JSON object (`'{"id":"12345"}'`); several are merged;
2. `--stdin`: a JSON object read from stdin;
3. `--raw-field <field>` or `--raw-field=<field>`: all of stdin, as text, stored in `<field>` unchanged, trailing newline included;
4. each `--<key> <value>` or `--<key>=<value>` flag.

`--stdin` and `--raw-field` cannot be combined. A flag value is sent as a string when the property in the tool's `inputSchema` takes one, also inside `anyOf`, `oneOf`, `allOf`, a `type` array, an `enum` or a local `$ref`: `--id 12345` sends `"12345"` there. A JSON array or object is sent as such when the property takes that too. For a property that takes no string, or that the schema does not describe, the CLI parses the value as JSON and falls back to a string only when parsing fails: `--count 3` sends `3`, `--draft true` sends `true`, `--labels '["bug"]'` sends an array.

Default: pass values whose type matters in one positional JSON object, and use `--raw-field` for long or multi-line text such as a file's contents:

```sh
portal-cli issue_get '{"id":"12345"}'
portal-cli comment_add '{"issue":"12345"}' --raw-field body < notes.md
jq -n --arg id "$ID" '{id: $id}' | portal-cli issue_get --stdin
```

A flag named `--help` or `-h` shows the schema instead of calling, so pass an argument named `help` in JSON.

### Read the result and the exit code

On success the CLI exits with 0 and prints the tool's text content to stdout, items joined by newlines and followed by one newline. Images and audio print as `[image <mime>]` or `[audio <mime>]`. When the tool returns no content, its `structuredContent` prints as indented JSON.

| Exit | Meaning                                                                                                                                                                     | What to do                                                          |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 0    | the call succeeded                                                                                                                                                          | read stdout                                                         |
| 1    | the tool reported an error (its text goes to stderr), the server returned an MCP error, refused the credentials or redirected, or stdout could not be written (a full disk) | read the first stderr line, then run its `Next:` line if it has one |
| 2    | a credential variable is not set; nothing was sent                                                                                                                          | set the variable named on `Placeholder env var:`                    |

Every failure prints its reason and then `Next: <command>` on stderr, and never prints credential values or the server URL.

```sh
out=$(portal-cli issue_get '{"id":"12345"}' 2>err.txt)
case $? in
  0) printf '%s\n' "$out" ;;
  2) echo "credentials not set:" >&2; cat err.txt >&2; exit 2 ;;
  *) echo "issue_get failed: $(head -n 1 err.txt)" >&2; exit 1 ;;
esac
```

### Read resources and expand prompts

```sh
portal-cli resources                          # resources, then resource templates
portal-cli resources 'docs://guide/intro.md'  # the bytes of one resource, blobs decoded
portal-cli prompts                            # name(arguments) and description
portal-cli prompts summarize '{"topic":"billing"}'
```

`resources <uri>` writes the first contents item as is, with no newline added, so it can be redirected into a file. Fill a template's placeholders yourself before reading it. Prompt arguments go only as one JSON object; flags are not read. A server without the capability answers `This server offers no resources.` (or prompts, or skills) with exit 1.

### Copy the server's MCP Skills

```sh
portal-cli skills                             # names, descriptions and files
portal-cli skills release-notes               # SKILL.md of one skill
portal-cli skills release-notes references/format.md
portal-cli skills --sync .agents/skills
```

Every file is checked against the size and SHA-256 digest that `skills/get` lists; a mismatch exits with 1 and prints nothing. `--sync <dir>` writes each skill into `<dir>/<skill>/`: it builds the files in `<dir>/.<skill>.partial`, deletes the existing `<dir>/<skill>/` and moves the new one into place. The names it wrote are in `<dir>/.<cli>.synced`; a later run removes the ones the server no longer offers and leaves every other directory alone. Runs that sync into the same directory at the same time wait for each other. Any local edit inside `<dir>/<skill>/` is lost.

## Common Mistakes

### HIGH: passing a string that looks like JSON as a flag

Wrong, when the schema does not describe `id` or gives it no type:

```sh
portal-cli issue_get --id 12345
```

The CLI sends `{"id":12345}`; the server rejects the number or looks up the wrong record. Right:

```sh
portal-cli issue_get '{"id":"12345"}'
```

Check `portal-cli schema <tool>` whenever you use flags, or use JSON for every argument.

### HIGH: treating every non-zero exit as a failed tool

Exit 2 means the CLI sent nothing because a credential variable is missing; retrying cannot help. Exit 1 also covers `refused the credentials (HTTP 401)` and redirects, which are configuration problems rather than tool errors. Read the stderr line before retrying.

### MEDIUM: expecting state between invocations

Each invocation starts and ends its own session. A tool that relies on a session created by an earlier call (for example a login or a cursor kept by the server) does not see it; pass the needed values as arguments on every call.

### MEDIUM: syncing a dynamic skill

`skills <name>` of a skill whose manifest lists no files fails with `Skill <name> is dynamic and has no digests to check.` and exit 1. `--sync` prints `<name>: skipped, …` for it and goes on with the others. When the server also offers resources, read such a skill's files with `portal-cli resources <uri>`, without a digest check.

## Completion

- The command exits with 0 and stdout holds the tool's answer.
- On exit 2, `portal-cli auth` shows the `(missing)` variable; set it and run again.
- On exit 1, the first stderr line names the cause and the `Next:` line names the command to run next, usually `portal-cli schema <tool>` for argument problems or `portal-cli auth` for credential and host problems.
- After `skills --sync <dir>`, the output ends with `Synced <n> skills into <dir>.`

If the CLI does not exist yet, create it with <skill:@r_masseater/veltrion#wrap-mcp-server>.

## 出典

- [README](../../README.md)
- [commands of the wrapped CLI](../../native/cli/src/wrapped.rs)
- [session and protocol negotiation](../../native/cli/src/session.rs)
- [failure messages and exit codes](../../native/cli/src/fail.rs)
- [credential checks](../../native/cli/src/auth.rs)
- [end-to-end tests](../../native/cli/src/e2e.rs)

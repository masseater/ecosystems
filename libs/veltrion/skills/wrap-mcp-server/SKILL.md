---
name: wrap-mcp-server
description: Use when turning one remote MCP server into a standalone command-line executable with @r_masseater/veltrion, so that an agent, a sandbox or a script can use the server's tools without an MCP client configuration. Covers choosing the credential flag for each header, cookie or query parameter the server expects (bearer, basic, custom header, cookie, query), keeping secrets out of the executable by naming environment variables such as Network Secret placeholders, the URL and host rules, and checking the new executable before handing it over. For running an executable that already exists, use call-wrapped-mcp-cli instead.
---

# wrap-mcp-server

`veltrion wrap` copies its own executable and appends the server's name, URL and the names of the environment variables that hold the credentials. The copy is the whole CLI: it reads those variables at run time and sends their values to the server unchanged.

## Setup

veltrion runs on Node.js 26.13.1 or later and ships executables for `darwin-arm64`, `linux-x64` (glibc) and `win32-x64` only. Run `wrap` on the operating system where the new CLI will run: the output is a copy of the veltrion executable of the host, so a CLI wrapped on Linux does not run on macOS or Windows. On macOS, `wrap` signs the output with `/usr/bin/codesign`; on Windows, give `--out` a name that ends in `.exe`.

```sh
vp dlx @r_masseater/veltrion wrap \
  --name portal-cli \
  --url https://mcp.example.com/mcp \
  --auth-header CF-Access-Client-Id=MCP_ACCESS_CLIENT_ID \
  --auth-header CF-Access-Client-Secret=MCP_ACCESS_CLIENT_SECRET \
  --out ~/.local/bin/portal-cli
```

Success prints `Wrote <path>.` and `Next: <path> --help`, and exits with 0. Any refusal prints the reason and `Next: veltrion --help` on stderr and exits with 1; nothing is written.

## Core Patterns

### Map each credential to one flag

Each flag takes the **name** of an environment variable, matching `^[A-Z_][A-Z0-9_]*$`, never its value. Write the name literally; never `$MCP_TOKEN` or `"$MCP_TOKEN"`.

| The server expects                | Flag                     | The variable holds                           |
| --------------------------------- | ------------------------ | -------------------------------------------- |
| `Authorization: Bearer <token>`   | `--auth-bearer VAR`      | the token, without the `Bearer` prefix       |
| `Authorization: Basic <base64>`   | `--auth-basic VAR`       | base64 of `user:password`, already encoded   |
| any other header, `Name: <value>` | `--auth-header Name=VAR` | the header value                             |
| a cookie, `Cookie: name=<value>`  | `--auth-cookie name=VAR` | the cookie value                             |
| a query parameter `?name=<value>` | `--auth-query name=VAR`  | the value, already percent-encoded for a URL |

- `--auth-header`, `--auth-cookie` and `--auth-query` repeat. Several cookies go out as one `Cookie` header joined with a semicolon and a space.
- `Authorization` and `Cookie` cannot be set with `--auth-header`; use `--auth-bearer`, `--auth-basic` or `--auth-cookie`.
- Give at most one of `--auth-bearer` and `--auth-basic`. A header name (case-insensitive), cookie name or query name given twice is refused, and so is a query name that `--url` already carries.
- Values are sent exactly as the variable holds them. veltrion does not base64-encode a basic credential and does not percent-encode a query value; it encodes only the query parameter's name.

Because only names are stored, a sandbox that puts a placeholder in the variable and swaps it for the real secret in outgoing requests keeps working.

### Give a URL and name the CLI accepts

- `--url` must be `https`. Plain `http` is accepted only for `localhost`, `127.0.0.1` and `[::1]`.
- The CLI sends requests only to the host of `--url`. It follows redirects on the same host (up to 10) and stops at a redirect to any other host, or from `https` to `http`, with exit code 1, so give the final MCP endpoint, not a URL that redirects elsewhere.
- `--name` may contain only letters, digits, `-`, `_` and `.`. The CLI prints it in its help and in every `Next:` line, and sends it as the MCP client name.
- `--out` may point into a directory that does not exist yet; it is created. The file is written in full and then moved into place with mode 755.

### Check the executable before handing it over

1. `<cli> auth` makes no request. For each credential it prints `Placeholder env var: NAME (present|missing)`, `Allowed hosts: <host>` and `Auth format: <format>`. Every variable you intended must appear, and in the environment that will run the CLI each must say `(present)`. These three lines are what a sandbox secret for this CLI must match.
2. `<cli> tools` connects. Exit code 0 with a tool list means the URL and credentials work. The CLI negotiates the newest MCP protocol it knows and falls back to `initialize` for servers of older protocols by itself; there is no flag for it.

## Common Mistakes

### Passing the secret instead of the variable name

Wrong:

```sh
vp dlx @r_masseater/veltrion wrap --name portal-cli --url https://mcp.example.com/mcp \
  --auth-bearer "$MCP_TOKEN" --out ./portal-cli
```

Right:

```sh
vp dlx @r_masseater/veltrion wrap --name portal-cli --url https://mcp.example.com/mcp \
  --auth-bearer MCP_TOKEN --out ./portal-cli
```

The shell expands `$MCP_TOKEN` before veltrion sees it. A value that does not look like a variable name is refused with `--auth-bearer takes the name of an environment variable matching ^[A-Z_][A-Z0-9_]*$, not its value`. A secret made only of capital letters, digits and `_` passes that check, is stored in the executable as a variable name, and the CLI then reports that variable as missing. If that happens, delete the output and wrap again with the name.

### HIGH: putting Authorization or Cookie into --auth-header

`--auth-header Authorization=MCP_TOKEN` is refused with `use --auth-bearer, --auth-basic or --auth-cookie for Authorization`. Use `--auth-bearer MCP_TOKEN` when the variable holds the bare token. When the server wants a scheme other than Bearer or Basic in `Authorization`, veltrion cannot send it.

### HIGH: giving --auth-basic the password variable

`--auth-basic MCP_PASSWORD` sends `Authorization: Basic <password>` and the server answers 401, which the CLI reports as `refused the credentials (HTTP 401)`. Put base64 of `user:password` into one variable, for example `MCP_BASIC=$(printf '%s' "$MCP_USER:$MCP_PASSWORD" | base64 | tr -d '\n')`, and pass `--auth-basic MCP_BASIC`.

### HIGH: copying the executable to another operating system

The output is the host's veltrion executable plus settings. Wrap on each target OS, or download the `veltrion-<target>` asset of a `veltrion-v*` GitHub Release of masseater/ecosystems on that OS and run its `wrap`.

### MEDIUM: plain http to a remote host

`--url http://mcp.example.com/mcp` is refused with `--url must be https (http only for localhost).` Use `https`, or `http://127.0.0.1:<port>/...` for a local test server.

## Completion

- `wrap` printed `Wrote <path>.` and exited with 0.
- `<cli> auth` lists exactly the intended variable names, host and formats, and every variable is `(present)` where the CLI will run. A `(missing)` variable makes every other command exit with 2.
- `<cli> tools` exits with 0. On exit 1 read the first line: `refused the credentials (HTTP 401)` or `(HTTP 403)` means the values or the sandbox secret do not match the host and format that `auth` printed; `redirected to <host>` means `--url` is not the final endpoint.
- Searching the output file for a secret value finds nothing, for example `grep -c "$MCP_TOKEN" ./portal-cli` prints 0.

To use the new CLI from scripts and agents, continue with <skill:@r_masseater/veltrion#call-wrapped-mcp-cli>.

## 出典

- [README](../../README.md)
- [wrap command](../../native/cli/src/wrap.rs)
- [credential flags](../../native/cli/src/auth.rs)
- [host and redirect rules](../../native/cli/src/net.rs)
- [end-to-end tests](../../native/cli/src/e2e.rs)
- [launcher and supported hosts](../../src/target.ts)

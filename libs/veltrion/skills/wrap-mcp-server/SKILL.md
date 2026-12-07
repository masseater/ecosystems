---
name: wrap-mcp-server
description: >
  Use when an agent without an MCP client, or one in a sandbox that swaps Network Secret
  placeholders into requests, must use one remote MCP server from the shell: wrapping the server
  into a CLI with veltrion wrap, choosing the auth flags, and reading the wrapped CLI's exit codes.
---

# wrap-mcp-server

`veltrion wrap` turns one Streamable HTTP MCP server into one executable. The executable keeps the
server's name, URL and the names of the environment variables that hold its credentials, never
their values.

## Wrap a server

```sh
npx @r_masseater/veltrion wrap --name portal-cli --url https://mcp.example.com/mcp \
  --auth-header CF-Access-Client-Id=MCP_ACCESS_CLIENT_ID \
  --auth-header CF-Access-Client-Secret=MCP_ACCESS_CLIENT_SECRET \
  --out ~/.local/bin/portal-cli
```

Without Node.js, download `veltrion-<target>` from a `veltrion-v*` GitHub Release of
masseater/ecosystems and run it the same way. The targets are `linux-x64-gnu`, `darwin-arm64`
and `win32-x64-msvc` (with `.exe`).

| Flag                     | Sent as                         |
| ------------------------ | ------------------------------- |
| `--auth-bearer VAR`      | `Authorization: Bearer <value>` |
| `--auth-basic VAR`       | `Authorization: Basic <value>`  |
| `--auth-header Name=VAR` | `Name: <value>`                 |
| `--auth-cookie name=VAR` | `Cookie: name=<value>`          |
| `--auth-query name=VAR`  | `?name=<value>` on the URL      |

`VAR` must match `^[A-Z_][A-Z0-9_]*$`. Values are sent unchanged, so a placeholder that the
sandbox replaces in outgoing requests reaches the server as the real secret. The URL must be
https, or http for localhost.

## Use the wrapped CLI

Start with `<cli> tools`, then `<cli> schema <tool>` and `<cli> <tool> '<json>'`. Arguments also
come from `--key value`, `--stdin` and `--raw-field <field>`. `<cli> skills --sync <dir>` writes
every MCP skill of the server into `<dir>/<skill>/`, each file checked against its size and
SHA-256 digest. Every message ends with the next command to run.

| Exit code | Meaning                                                                                                                                               |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0         | Done.                                                                                                                                                 |
| 1         | The server refused, failed or redirected to another host. The message names the host and, for HTTP 401 or 403, the variables to check.                |
| 2         | A credential variable is not set. stderr names it as `Placeholder env var`, with `Allowed hosts` and `Auth format`: set up that secret and run again. |

`<cli> auth` shows the same three fields for every variable and whether each is set.

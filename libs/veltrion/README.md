# @r_masseater/veltrion

Wrap one remote MCP server into a standalone CLI executable.

```sh
vp dlx @r_masseater/veltrion wrap --name portal-cli --url https://mcp.example.com/mcp \
  --auth-header CF-Access-Client-Id=MCP_ACCESS_CLIENT_ID \
  --auth-header CF-Access-Client-Secret=MCP_ACCESS_CLIENT_SECRET \
  --out ~/.local/bin/portal-cli
portal-cli tools
```

The executables are also attached to the `veltrion-v*` GitHub Releases of this repository.

## Core Concepts

- **Wrap**: turning one remote MCP server into one executable file.
- **Tool call**: each tool of the server is a command that takes JSON or `--key value`.
- **Credential reference**: the executable stores the names of environment variables, never their values.

## What the wrapped CLI does

- `tools [pattern]`, `schema <tool>`, `<tool> --help`
- `call <tool> '<json>'`, `<tool> '<json>'`, `--stdin`, `--key value` and `--raw-field key value`
- `skills`, `skills <name> [path]`, `skills --sync <dir>`: MCP Skills, each file checked against the size and SHA-256 digest of its manifest
- `resources [uri]`, `prompts [name]`
- `auth`: the variables it reads, the allowed host and the format of each credential

It negotiates the 2026-07-28 protocol with `server/discover` and falls back to `initialize` for 2025-11-25 servers.

## Credentials

`wrap` stores only the names of environment variables, never their values.

| Flag                     | Sent as                           |
| ------------------------ | --------------------------------- |
| `--auth-bearer VAR`      | `Authorization: Bearer <value>`   |
| `--auth-basic VAR`       | `Authorization: Basic <value>`    |
| `--auth-header Name=VAR` | `Name: <value>`                   |
| `--auth-cookie name=VAR` | `Cookie: name=<value>`            |
| `--auth-query name=VAR`  | `?name=<value>` on the server URL |

Values are sent unchanged, so a sandbox that swaps a placeholder for the real secret in outgoing requests keeps working. When a variable is missing, the CLI names it with the allowed host and the format and exits with code 2. When the server refuses the credentials it exits with code 1 without printing them.

Requests go only to the host of the URL. TLS trusts the system certificates and `SSL_CERT_FILE`.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/veltrion": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

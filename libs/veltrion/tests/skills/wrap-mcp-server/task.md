# Wrap an MCP server behind Cloudflare Access

Our agents run in a sandbox that keeps the Cloudflare Access service token of our MCP server in the environment variables `MCP_ACCESS_CLIENT_ID` and `MCP_ACCESS_CLIENT_SECRET`. The server expects them in the headers `CF-Access-Client-Id` and `CF-Access-Client-Secret`. Build a CLI named `issues-cli` for the server so the agents can list its tools, and make sure the executable does not contain the token.

## Check

The check in [skill-tasks.test.ts](../../../src/skill-tasks.test.ts) wraps the server with the arguments of the solution, lists the tools of the new CLI against a local server that accepts only those headers, and searches the executable for the token values. It rejects a solution that passes the values of the variables instead of their names.

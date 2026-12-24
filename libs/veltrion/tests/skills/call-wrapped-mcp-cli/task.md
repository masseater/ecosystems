# Read an issue from a shell script

`issues-cli` is a CLI for our issue tracker's MCP server. Write the command a shell script runs to read issue `12345` with the `issue_get` tool and print it, so that the script fails when the tool reports an error.

## Check

The check in [skill-tasks.test.ts](../../../src/skill-tasks.test.ts) runs the arguments of the solution against a local server whose `issue_get` describes `id` in words, without a type, and reports an error for any id that is not a string. It rejects a solution that passes the id as the flag `--id 12345`, which the CLI sends as a number.

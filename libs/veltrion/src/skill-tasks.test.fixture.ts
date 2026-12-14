/** @hime5 veltrion.skill-tasks.access-id-variable */
export const ACCESS_ID_VARIABLE = "MCP_ACCESS_CLIENT_ID";

/** @hime5 veltrion.skill-tasks.access-secret-variable */
export const ACCESS_SECRET_VARIABLE = "MCP_ACCESS_CLIENT_SECRET";

/** @hime5 veltrion.skill-tasks.access-id */
export const ACCESS_ID = "8f3c2e.access";

/** @hime5 veltrion.skill-tasks.access-secret */
export const ACCESS_SECRET = "fixture-access-secret";

/** @hime5 veltrion.skill-tasks.cli-name */
export const CLI_NAME = "issues-cli";

/** @hime5 veltrion.skill-tasks.issue-id */
export const ISSUE_ID = "12345";

/** @hime5 veltrion.skill-tasks.issue-arguments */
export const ISSUE_ARGUMENTS = `{"id":"${ISSUE_ID}"}`;

/** @hime5 veltrion.skill-tasks.issue-tool */
export const ISSUE_TOOL = {
  name: "issue_get",
  description: "Read one issue by its id.",
  inputSchema: {
    type: "object",
    properties: { id: { anyOf: [{ type: "string" }, { type: "null" }] } },
    required: ["id"],
  },
} as const;

/** @hime5 veltrion.skill-tasks.legacy-protocol */
export const LEGACY_PROTOCOL = "2025-11-25";

/** @hime5 veltrion.skill-tasks.accepted */
export const ACCEPTED = 202;

/** @hime5 veltrion.skill-tasks.unauthorized */
export const UNAUTHORIZED = 401;

/** @hime5 veltrion.skill-tasks.method-not-found */
export const METHOD_NOT_FOUND = -32_601;

/** @hime5 veltrion.skill-tasks.success */
export const SUCCESS = 0;

/** @hime5 veltrion.skill-tasks.failure */
export const FAILURE = 1;

/** @hime5 veltrion.skill-tasks.wrapped */
export const WRAPPED = { wrapped: SUCCESS, listed: true, leaks: false } as const;

/** @hime5 veltrion.skill-tasks.timeout */
export const TIMEOUT = 60_000;

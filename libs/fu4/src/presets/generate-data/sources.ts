/**
 * Raw content root of the GitHub docs repository, from which reference pages and reusable snippets
 * are downloaded.
 * @hime5 fu4.sources.docs-root
 */
export const DOCS_ROOT = "https://raw.githubusercontent.com/github/docs/refs/heads/main";

/**
 * Folder of the GitHub Actions reference pages inside the docs repository.
 * @hime5 fu4.sources.reference
 */
const REFERENCE = `${DOCS_ROOT}/content/actions/reference`;

/**
 * Docs page listing the expression contexts and their properties available to workflows.
 * @hime5 fu4.sources.contexts
 */
export const CONTEXTS = `${REFERENCE}/workflows-and-actions/contexts.md`;

/**
 * Docs page listing the events that can trigger a workflow and their activity types.
 * @hime5 fu4.sources.events
 */
export const EVENTS = `${REFERENCE}/workflows-and-actions/events-that-trigger-workflows.md`;

/**
 * Docs page listing the labels of standard GitHub-hosted runners.
 * @hime5 fu4.sources.standard-runners
 */
export const STANDARD_RUNNERS = `${REFERENCE}/runners/github-hosted-runners.md`;

/**
 * Docs page describing the labels of larger GitHub-hosted runners.
 * @hime5 fu4.sources.larger-runners
 */
export const LARGER_RUNNERS = `${REFERENCE}/runners/larger-runners.md`;

/**
 * Docs page listing the default labels a self-hosted runner carries.
 * @hime5 fu4.sources.self-hosted
 */
export const SELF_HOSTED = `${DOCS_ROOT}/content/actions/how-tos/manage-runners/self-hosted-runners/use-in-a-workflow.md`;

/**
 * Docs snippet listing the shells a run step may name.
 * @hime5 fu4.sources.shells
 */
export const SHELLS = `${DOCS_ROOT}/data/reusables/actions/supported-shells.md`;

/**
 * SchemaStore folder holding the JSON schemas of workflow and action files.
 * @hime5 fu4.sources.schemas
 */
const SCHEMAS = "https://raw.githubusercontent.com/SchemaStore/schemastore/master/src/schemas/json";

/**
 * SchemaStore JSON schema for workflow files, used to learn their allowed keys.
 * @hime5 fu4.sources.workflow-schema
 */
export const WORKFLOW_SCHEMA = `${SCHEMAS}/github-workflow.json`;

/**
 * SchemaStore JSON schema for action metadata files, used to learn their allowed keys.
 * @hime5 fu4.sources.action-schema
 */
export const ACTION_SCHEMA = `${SCHEMAS}/github-action.json`;

/**
 * Actionlint's pinned list of popular actions, the starting set for the known action metadata.
 * @hime5 fu4.sources.popular-seed
 */
export const POPULAR_SEED =
  "https://raw.githubusercontent.com/rhysd/actionlint/v1.7.12/scripts/generate-popular-actions/popular_actions.json";

/**
 * Builds the raw download address of a file in a GitHub repository from its owner, repository, ref
 * and path.
 */
export const rawFile = (path: string): string => `https://raw.githubusercontent.com/${path}`;

/**
 * Workflow schema of the official actions language services, which tells which contexts each key
 * may use.
 * @hime5 fu4.sources.workflow-parser-schema
 */
export const WORKFLOW_PARSER_SCHEMA =
  "https://raw.githubusercontent.com/actions/languageservices/main/workflow-parser/src/workflow-v1.0.json";

/**
 * Runner source file that lists the properties the runner fills into the github context.
 * @hime5 fu4.sources.runner-github-context
 */
export const RUNNER_GITHUB_CONTEXT =
  "https://raw.githubusercontent.com/actions/runner/main/src/Runner.Worker/GitHubContext.cs";

/**
 * Pinned data folder of zizmor, holding its security knowledge about actions and contexts.
 * @hime5 fu4.sources.zizmor-data
 */
export const ZIZMOR_DATA =
  "https://raw.githubusercontent.com/zizmorcore/zizmor/v1.33.1/crates/zizmor/data";

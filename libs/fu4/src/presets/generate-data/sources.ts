/** @hime5 fu4.sources.docs-root Raw content root of the GitHub docs repository, from which reference pages and reusable snippets are downloaded. */
export const DOCS_ROOT = "https://raw.githubusercontent.com/github/docs/refs/heads/main";

/** @hime5 fu4.sources.reference Folder of the GitHub Actions reference pages inside the docs repository. */
const REFERENCE = `${DOCS_ROOT}/content/actions/reference`;

/** @hime5 fu4.sources.contexts Docs page listing the expression contexts and their properties available to workflows. */
export const CONTEXTS = `${REFERENCE}/workflows-and-actions/contexts.md`;

/** @hime5 fu4.sources.events Docs page listing the events that can trigger a workflow and their activity types. */
export const EVENTS = `${REFERENCE}/workflows-and-actions/events-that-trigger-workflows.md`;

/** @hime5 fu4.sources.standard-runners Docs page listing the labels of standard GitHub-hosted runners. */
export const STANDARD_RUNNERS = `${REFERENCE}/runners/github-hosted-runners.md`;

/** @hime5 fu4.sources.larger-runners Docs page describing the labels of larger GitHub-hosted runners. */
export const LARGER_RUNNERS = `${REFERENCE}/runners/larger-runners.md`;

/** @hime5 fu4.sources.self-hosted Docs page listing the default labels a self-hosted runner carries. */
export const SELF_HOSTED = `${DOCS_ROOT}/content/actions/how-tos/manage-runners/self-hosted-runners/use-in-a-workflow.md`;

/** @hime5 fu4.sources.shells Docs snippet listing the shells a run step may name. */
export const SHELLS = `${DOCS_ROOT}/data/reusables/actions/supported-shells.md`;

/** @hime5 fu4.sources.schemas SchemaStore folder holding the JSON schemas of workflow and action files. */
const SCHEMAS = "https://raw.githubusercontent.com/SchemaStore/schemastore/master/src/schemas/json";

/** @hime5 fu4.sources.workflow-schema SchemaStore JSON schema for workflow files, used to learn their allowed keys. */
export const WORKFLOW_SCHEMA = `${SCHEMAS}/github-workflow.json`;

/** @hime5 fu4.sources.action-schema SchemaStore JSON schema for action metadata files, used to learn their allowed keys. */
export const ACTION_SCHEMA = `${SCHEMAS}/github-action.json`;

/** @hime5 fu4.sources.popular-seed Actionlint's pinned list of popular actions, the starting set for the known action metadata. */
export const POPULAR_SEED =
  "https://raw.githubusercontent.com/rhysd/actionlint/v1.7.12/scripts/generate-popular-actions/popular_actions.json";

export const rawFile = (path: string): string => `https://raw.githubusercontent.com/${path}`;

/** @hime5 fu4.sources.workflow-parser-schema Workflow schema of the official actions language services, which tells which contexts each key may use. */
export const WORKFLOW_PARSER_SCHEMA =
  "https://raw.githubusercontent.com/actions/languageservices/main/workflow-parser/src/workflow-v1.0.json";

/** @hime5 fu4.sources.runner-github-context Runner source file that lists the properties the runner fills into the github context. */
export const RUNNER_GITHUB_CONTEXT =
  "https://raw.githubusercontent.com/actions/runner/main/src/Runner.Worker/GitHubContext.cs";

/** @hime5 fu4.sources.zizmor-data Pinned data folder of zizmor, holding its security knowledge about actions and contexts. */
export const ZIZMOR_DATA =
  "https://raw.githubusercontent.com/zizmorcore/zizmor/v1.33.1/crates/zizmor/data";

import { Option } from "effect";

/** One input an action declares, with whether callers must pass it and any deprecation notice. */
export interface ActionInput {
  readonly name: string;
  readonly required: boolean;
  readonly deprecated: boolean;
  readonly deprecationMessage: string;
}

/**
 * The runs section of an action's metadata: the runner and the entry files, image or steps it uses.
 */
export interface ActionRuns {
  readonly using: string;
  readonly main: string;
  readonly pre: string;
  readonly preIf: string;
  readonly post: string;
  readonly postIf: string;
  readonly steps: Option.Option<number>;
  readonly image: string;
  readonly preEntrypoint: string;
  readonly entrypoint: string;
  readonly postEntrypoint: string;
  readonly args: boolean;
  readonly env: boolean;
}

/** Icon and color an action shows on the GitHub Marketplace. */
export interface Branding {
  readonly icon: string;
  readonly color: string;
}

/**
 * What the workflow checks know about an action from its action.yml, including its inputs, outputs
 * and runs section.
 */
export interface ActionMetadata {
  readonly name: string;
  readonly description: string;
  readonly inputs: Readonly<Record<string, ActionInput>>;
  readonly outputs: Readonly<Record<string, string>>;
  readonly skipInputs: boolean;
  readonly skipOutputs: boolean;
  readonly runs: ActionRuns;
  readonly branding: Branding;
}

/**
 * Runs section with nothing set, the starting point for metadata decoded from a file or taken from
 * the popular actions list.
 * @hime5 fu4.action-types.empty-runs
 */
export const EMPTY_RUNS: ActionRuns = {
  using: "",
  main: "",
  pre: "",
  preIf: "",
  post: "",
  postIf: "",
  steps: Option.none(),
  image: "",
  preEntrypoint: "",
  entrypoint: "",
  postEntrypoint: "",
  args: false,
  env: false,
};

/**
 * Action metadata with nothing set, filled in by the decoders of local and popular actions.
 * @hime5 fu4.action-types.empty-action
 */
export const EMPTY_ACTION: ActionMetadata = {
  name: "",
  description: "",
  inputs: {},
  outputs: {},
  skipInputs: false,
  skipOutputs: false,
  runs: EMPTY_RUNS,
  branding: { icon: "", color: "" },
};

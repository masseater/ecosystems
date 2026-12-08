import type { Option } from "effect";

import type { DockerUses, EnvValue, If, LoE, Uses } from "./common-model.ts";

/** @hime5 fu4.action-model.action-step-body */
export type ActionStepBody =
  | {
      readonly type: "uses";
      readonly uses: Uses;
      readonly with: LoE<ReadonlyMap<string, EnvValue>>;
    }
  | {
      readonly type: "run";
      readonly run: string;
      readonly shell: LoE<string>;
      readonly workingDirectory: Option.Option<string>;
    };

/** @hime5 fu4.action-model.action-step-model */
export interface ActionStepModel {
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly name: Option.Option<string>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
  readonly body: ActionStepBody;
}

/** @hime5 fu4.action-model.docker-image */
export type DockerImage =
  | { readonly type: "dockerfile" }
  | { readonly type: "image"; readonly image: LoE<DockerUses> };

/** @hime5 fu4.action-model.runs */
export type Runs =
  | { readonly type: "javascript"; readonly using: string }
  | {
      readonly type: "composite";
      readonly using: string;
      readonly steps: readonly ActionStepModel[];
    }
  | {
      readonly type: "docker";
      readonly using: string;
      readonly image: DockerImage;
      readonly env: ReadonlyMap<string, EnvValue>;
    };

/** @hime5 fu4.action-model.action-model */
export interface ActionModel {
  readonly name: Option.Option<string>;
  readonly inputs: readonly string[];
  readonly runs: Runs;
}

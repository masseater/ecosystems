import type { Option } from "effect";

import type { DockerUses, EnvValue, If, LoE, Uses } from "./common-model.ts";

/**
 * What a composite action step does: call another action with inputs, or run a shell script with
 * its shell and working directory.
 */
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

/**
 * One step of a composite action with its id, condition, display label, environment and body, as
 * the audit reads it.
 */
export interface ActionStepModel {
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly name: Option.Option<string>;
  readonly env: LoE<ReadonlyMap<string, EnvValue>>;
  readonly body: ActionStepBody;
}

/**
 * Where a Docker action gets its image: built from the action's Dockerfile or pulled from a named
 * image reference.
 */
export type DockerImage =
  | { readonly type: "dockerfile" }
  | { readonly type: "image"; readonly image: LoE<DockerUses> };

/**
 * How a GitHub action executes: as JavaScript on a Node runtime, as composite steps, or in a Docker
 * container with its environment.
 */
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

/**
 * A parsed action.yml reduced to its display label, declared inputs and execution settings for
 * auditing.
 */
export interface ActionModel {
  readonly name: Option.Option<string>;
  readonly inputs: readonly string[];
  readonly runs: Runs;
}

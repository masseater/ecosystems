/** Value kinds a reusable workflow input can declare. */
export type CallInputKind = "any" | "boolean" | "number" | "string";

/** An input a reusable workflow accepts, and whether callers must pass it. */
export interface CallInput {
  readonly name: string;
  readonly required: boolean;
  readonly kind: CallInputKind;
}

/** A secret a reusable workflow accepts, and whether callers must pass it. */
export interface CallSecret {
  readonly name: string;
  readonly required: boolean;
}

/** Interface a reusable workflow offers callers: its inputs, outputs and secrets. */
export interface ReusableMetadata {
  readonly inputs: Readonly<Record<string, CallInput>>;
  readonly outputs: Readonly<Record<string, string>>;
  readonly secrets: Readonly<Record<string, CallSecret>>;
}

/**
 * Interface of a reusable workflow that declares nothing, used when its workflow_call trigger has
 * no settings.
 * @hime5 fu4.reusable-model.empty-metadata
 */
export const EMPTY_METADATA: ReusableMetadata = { inputs: {}, outputs: {}, secrets: {} };

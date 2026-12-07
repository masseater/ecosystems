import { Array as Arr, Effect, Schema, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { failedWith } from "./errors.ts";
import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { isRetiredRuntime } from "./runtime.ts";
import { ACTION_SCHEMA } from "./sources.ts";

/** Schema node that lists its allowed values. */
const Enumerated = Schema.Struct({ enum: Schema.Array(Schema.String) });

/** Part of the action schema listing the colors and icons an action's branding may use. */
const Branding = Schema.Struct({
  properties: Schema.Struct({ color: Enumerated, icon: Enumerated }),
});

/** Part of the action schema listing the runtimes a JavaScript action may run on. */
const JavaScriptRuns = Schema.Struct({ properties: Schema.Struct({ using: Enumerated }) });

/** Parts of the action metadata JSON schema that the vocabulary reader needs. */
const ActionSchema = Schema.Struct({
  properties: Schema.Struct({ branding: Branding }),
  definitions: Schema.Struct({ "runs-javascript": JavaScriptRuns }),
});

/** Parses the downloaded action metadata JSON schema. */
const decodeActionSchema = Schema.decodeEffect(Schema.fromJsonString(ActionSchema));

/** Values an action.yml may use for branding color and icon and for its JavaScript runtime. */
export interface ActionVocabulary {
  readonly colors: readonly string[];
  readonly icons: readonly string[];
  readonly runtimes: readonly string[];
}

/**
 * Generates the allowed branding colors, icons and current JavaScript runtimes from the SchemaStore
 * action schema.
 * @internal
 * @hime5 fu4.generate-data.action-schema.action-vocabulary
 */
export const actionVocabulary: Effect.Effect<
  ActionVocabulary,
  GenerateDataError,
  HttpClient.HttpClient
> = Effect.gen(function* actionVocabulary() {
  const source = yield* fetchText(ACTION_SCHEMA);
  const schema = yield* decodeActionSchema(source).pipe(
    Effect.mapError(failedWith("could not read the action schema")),
  );
  const { color, icon } = schema.properties.branding.properties;
  const { using } = schema.definitions["runs-javascript"].properties;
  return {
    colors: color.enum,
    icons: icon.enum,
    runtimes: pipe(
      using.enum,
      Arr.filter((runtime) => !isRetiredRuntime(runtime)),
    ),
  };
});

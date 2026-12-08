import { Array as Arr, Effect, Option, Record as Rec, Schema, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { failedWith } from "./errors.ts";
import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { WORKFLOW_SCHEMA } from "./sources.ts";

/**
 * Prefix of a JSON schema reference to a definition in the same schema.
 * @hime5 fu4.generate-data.permissions.reference-prefix
 */
const REFERENCE_PREFIX = "#/definitions/";

/**
 * Name of the schema definition that lists every permission scope a job or workflow can request.
 * @hime5 fu4.generate-data.permissions.scopes-definition
 */
const SCOPES = "permissions-event";

/** Allowed access levels of a permission scope, when the schema lists them inline. */
const Levels = Schema.String.pipe(Schema.Array, Schema.optionalKey);

/** Schema entry of one permission scope, with its access levels inline or by reference. */
const Scope = Schema.Struct({ enum: Levels, $ref: Schema.optionalKey(Schema.String) });

/** Definition in the workflow JSON schema that the permission reader looks at. */
const Definition = Schema.Struct({
  enum: Levels,
  properties: Schema.optionalKey(Schema.Record(Schema.String, Scope)),
});

/** Part of the workflow JSON schema that holds its named definitions. */
const WorkflowSchema = Schema.Struct({ definitions: Schema.Record(Schema.String, Definition) });

/** Named definitions of the workflow JSON schema. */
type Definitions = (typeof WorkflowSchema.Type)["definitions"];

/** Parses the downloaded workflow JSON schema. */
const decodeWorkflowSchema = Schema.decodeEffect(Schema.fromJsonString(WorkflowSchema));

/** Follows a definition reference and gives the access levels it lists. */
const referenced = (
  definitions: Definitions,
  reference: string,
): Option.Option<readonly string[]> =>
  pipe(
    Rec.get(definitions, Str.replace(REFERENCE_PREFIX, "")(reference)),
    Option.flatMap((definition) => Option.fromNullishOr(definition.enum)),
  );

/**
 * Gives the access levels a permission scope accepts, following a reference when they are not
 * inline.
 */
const levelsOf =
  (definitions: Definitions) =>
  (scope: typeof Scope.Type): readonly string[] =>
    pipe(
      Option.fromNullishOr(scope.enum),
      Option.orElse(() =>
        pipe(
          Option.fromNullishOr(scope.$ref),
          Option.flatMap((reference) => referenced(definitions, reference)),
        ),
      ),
      Option.getOrElse(Arr.empty<string>),
    );

/**
 * Generates the permission scopes and their access levels from the SchemaStore workflow schema.
 * @internal
 * @hime5 fu4.generate-data.permissions.permissions
 */
export const permissions: Effect.Effect<
  Record<string, readonly string[]>,
  GenerateDataError,
  HttpClient.HttpClient
> = Effect.gen(function* permissions() {
  const source = yield* fetchText(WORKFLOW_SCHEMA);
  const schema = yield* decodeWorkflowSchema(source).pipe(
    Effect.mapError(failedWith("could not read the workflow schema")),
  );
  const scopes = pipe(
    Rec.get(schema.definitions, SCOPES),
    Option.flatMap((definition) => Option.fromNullishOr(definition.properties)),
    Option.getOrElse(Rec.empty<string, typeof Scope.Type>),
  );
  return pipe(
    Rec.toEntries(scopes),
    Arr.sortWith(([name]) => name, Str.Order),
    Arr.map(([name, scope]) => [name, levelsOf(schema.definitions)(scope)] as const),
    Rec.fromEntries,
  );
});

import { Array as Arr, Effect, Option, Record as Rec, Schema, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";

import { failedWith } from "./errors.ts";
import type { GenerateDataError } from "./errors.ts";
import { fetchText } from "./fetch.ts";
import { WORKFLOW_SCHEMA } from "./sources.ts";

/** @hime5 fu4.generate-data.permissions.reference-prefix Prefix of a JSON schema reference to a definition in the same schema. */
const REFERENCE_PREFIX = "#/definitions/";

/** @hime5 fu4.generate-data.permissions.scopes-definition Name of the schema definition that lists every permission scope a job or workflow can request. */
const SCOPES = "permissions-event";

const Levels = Schema.String.pipe(Schema.Array, Schema.optionalKey);

const Scope = Schema.Struct({ enum: Levels, $ref: Schema.optionalKey(Schema.String) });

const Definition = Schema.Struct({
  enum: Levels,
  properties: Schema.optionalKey(Schema.Record(Schema.String, Scope)),
});

const WorkflowSchema = Schema.Struct({ definitions: Schema.Record(Schema.String, Definition) });

type Definitions = (typeof WorkflowSchema.Type)["definitions"];

const decodeWorkflowSchema = Schema.decodeEffect(Schema.fromJsonString(WorkflowSchema));

const referenced = (
  definitions: Definitions,
  reference: string,
): Option.Option<readonly string[]> =>
  pipe(
    Rec.get(definitions, Str.replace(REFERENCE_PREFIX, "")(reference)),
    Option.flatMap((definition) => Option.fromNullishOr(definition.enum)),
  );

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

/** @hime5 fu4.generate-data.permissions.permissions Generates the permission scopes and their access levels from the SchemaStore workflow schema. @internal */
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

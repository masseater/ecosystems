import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Record as Rec,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { ExprError } from "#/presets/expression/ast.ts";
import { describe, objectOf } from "#/presets/expression/types.ts";
import type { ExprType, ObjectType } from "#/presets/expression/types.ts";

import { checkerOf } from "./checker.ts";
import type { Checker } from "./checker.ts";
import { parse } from "./parser.ts";

/**
 * Gzipped JSON of the expressions recorded from actionlint's tests.
 * @hime5 fu4.test.actionlint-expressions.fixture
 */
const FIXTURE = "fixtures/actionlint/expressions.json.gz";

/**
 * List of recorded case ids that are known to differ from actionlint.
 * @hime5 fu4.test.actionlint-expressions.known-failures
 */
const KNOWN = "fixtures/actionlint/expressions-known-failures.txt";

/**
 * Name of the recorded update that sets the workflow_dispatch inputs.
 * @hime5 fu4.test.actionlint-expressions.dispatch-update
 */
const DISPATCH = "dispatchInputs";

/**
 * Name of the recorded update that sets the inputs context.
 * @hime5 fu4.test.actionlint-expressions.inputs-update
 */
const INPUTS = "inputs";

/**
 * Step back to the update recorded just before the current one.
 * @hime5 fu4.test.actionlint-expressions.next
 */
const NEXT = 1;

/**
 * Result reported for cases that need custom function signatures, which the checker does not
 * support.
 * @hime5 fu4.test.actionlint-expressions.custom-functions
 */
const CUSTOM_FUNCTIONS = "not run: custom function signatures";

/**
 * Object type as actionlint recorded it, with named properties and an optional type for other keys.
 */
interface RecordedObject {
  readonly kind: "object";
  readonly props: Readonly<Record<string, RecordedType>>;
  readonly mapped: RecordedType | null;
}

/** Array type as actionlint recorded it, with its element type and whether it is dereferenced. */
interface RecordedArray {
  readonly kind: "array";
  readonly elem: RecordedType;
  readonly deref: boolean;
}

/** Any expression type as actionlint recorded it. */
type RecordedType =
  | { readonly kind: "any" | "null" | "number" | "bool" | "string" }
  | RecordedObject
  | RecordedArray;

/** Deferred reference to the recursive type schema. */
type Lazy = () => Schema.Codec<RecordedType>;

/** Schema of a recorded object type, referring back to the whole type schema for its members. */
const objectMember = (lazy: Lazy): Schema.Codec<RecordedObject> =>
  Schema.Struct({
    kind: Schema.Literal("object"),
    props: Schema.Record(Schema.String, Schema.suspend(lazy)),
    mapped: Schema.NullOr(Schema.suspend(lazy)),
  });

/** Schema of a recorded array type, referring back to the whole type schema for its element. */
const arrayMember = (lazy: Lazy): Schema.Codec<RecordedArray> =>
  Schema.Struct({
    kind: Schema.Literal("array"),
    elem: Schema.suspend(lazy),
    deref: Schema.Boolean,
  });

/** Schema of a recorded type that has no inner types. */
const PrimitiveSchema = Schema.Struct({
  kind: Schema.Literals(["any", "null", "number", "bool", "string"]),
});

/** Recursive schema of any recorded expression type. */
const TypeSchema: Schema.Codec<RecordedType> = Schema.Union([
  PrimitiveSchema,
  objectMember(() => TypeSchema),
  arrayMember(() => TypeSchema),
]);

/** Schema of an error actionlint reported, with its message and position. */
const ErrorSchema = Schema.Struct({
  message: Schema.String,
  line: Schema.Int,
  column: Schema.Int,
});

/** Schema of a recorded parse case: the source and the error it fails with, if any. */
const ParseSchema = Schema.Struct({
  id: Schema.String,
  src: Schema.String,
  error: Schema.NullOr(ErrorSchema),
});

/** Schema of one recorded change to the checker's variables before a check. */
const UpdateSchema = Schema.Struct({ name: Schema.String, type: TypeSchema });

/**
 * Schema of a recorded check case: the checker setup, the source, and the type and errors
 * actionlint found.
 */
const CheckSchema = Schema.Struct({
  id: Schema.String,
  src: Schema.String,
  untrusted: Schema.Boolean,
  configVars: Schema.String.pipe(Schema.Array, Schema.NullOr),
  contexts: Schema.Array(Schema.String),
  specialFunctions: Schema.Array(Schema.String),
  updates: Schema.Array(UpdateSchema),
  vars: Schema.Record(Schema.String, TypeSchema),
  removedVars: Schema.Array(Schema.String),
  customFunctions: Schema.Boolean,
  type: Schema.String,
  errors: Schema.Array(ErrorSchema),
});

/** One recorded parse case. */
type ParseCase = typeof ParseSchema.Type;

/** One recorded check case. */
type CheckCase = typeof CheckSchema.Type;

/** One recorded change to the checker's variables. */
type Update = typeof UpdateSchema.Type;

/** Decoder of the whole fixture JSON into parse and check cases. */
const Recorded = Schema.fromJsonString(
  Schema.Struct({ parses: Schema.Array(ParseSchema), checks: Schema.Array(CheckSchema) }),
);

/** Expected and actual results of one recorded case. */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

/** Formats an error as position and message so that errors compare as text. */
const errorKey = ({
  message,
  line,
  column,
}: Pick<ExprError, "message" | "line" | "column">): string =>
  `${String(line)}:${String(column)} ${message}`;

/** Builds the checker's expression type from a recorded type. */
const typeOf = (recorded: RecordedType): ExprType => {
  if (recorded.kind === "object") {
    return objectOf(pipe(recorded.props, Rec.map(typeOf)))(
      pipe(Option.fromNullishOr(recorded.mapped), Option.map(typeOf)),
    );
  }
  if (recorded.kind === "array") {
    return { kind: "array", elem: typeOf(recorded.elem), deref: recorded.deref };
  }
  return { kind: recorded.kind };
};

/** Builds an object type from a recorded type, falling back to an empty object. */
const objectTypeOf = (recorded: RecordedType): ObjectType => {
  const type = typeOf(recorded);
  if (type.kind === "object") {
    return type;
  }
  return objectOf({})(Option.none());
};

/**
 * Whether the update before the given one set the dispatch inputs, which already cover the inputs
 * context.
 */
const followsDispatch = (updates: readonly Update[], index: number): boolean =>
  pipe(
    Arr.get(updates, index - NEXT),
    Option.exists((before) => before.name === DISPATCH),
  );

/** Applies an object type to one of the checker's special contexts. */
type Updater = (checker: Checker) => (type: ObjectType) => void;

/**
 * Checker methods for the recorded updates that set a special context rather than a plain variable.
 * @hime5 fu4.test.actionlint-expressions.updaters
 */
const UPDATERS: Readonly<Record<string, Updater>> = {
  [DISPATCH]: (checker) => checker.updateDispatchInputs,
  [INPUTS]: (checker) => checker.updateInputs,
  secrets: (checker) => checker.updateSecrets,
};

/** Replays one recorded update on the checker, skipping inputs that follow dispatch inputs. */
const apply =
  (checker: Checker, updates: readonly Update[]) =>
  (update: Update, index: number): void => {
    if (update.name === INPUTS && followsDispatch(updates, index)) {
      return;
    }
    const type = objectTypeOf(update.type);
    Option.match(Rec.get(UPDATERS, update.name), {
      onNone: () => {
        checker.setVar(update.name, type);
      },
      onSome: (updater) => {
        updater(checker)(type);
      },
    });
  };

/** Compares the error the parser gives for a recorded source with actionlint's. */
const parseOutcome = (found: ParseCase): Outcome => ({
  id: found.id,
  want: pipe(Option.fromNullishOr(found.error), Option.map(errorKey), Option.toArray),
  have: Result.match(parse(found.src).result, {
    onFailure: (error) => [errorKey(error)],
    onSuccess: () => [],
  }),
});

/** Sets up a checker with the contexts, functions and variables a recorded case used. */
const checkerFor = (found: CheckCase): Checker => {
  const checker = checkerOf({
    untrusted: found.untrusted,
    configVars: Option.fromNullishOr(found.configVars),
  });
  checker.setAvailability({ contexts: found.contexts, functions: found.specialFunctions });
  for (const name of found.removedVars) {
    checker.removeVar(name);
  }
  for (const [name, type] of Rec.toEntries(found.vars)) {
    checker.setVar(name, typeOf(type));
  }
  const applied = apply(checker, found.updates);
  for (const [index, update] of found.updates.entries()) {
    applied(update, index);
  }
  return checker;
};

/** Compares the type and errors the checker gives for a recorded source with actionlint's. */
const checkOutcome = (found: CheckCase): Outcome => {
  const want = [`type ${found.type}`, ...pipe(found.errors, Arr.map(errorKey))];
  if (found.customFunctions) {
    return { id: found.id, want, have: [CUSTOM_FUNCTIONS] };
  }
  const checker = checkerFor(found);
  return Result.match(parse(found.src).result, {
    onFailure: (error) => ({ id: found.id, want, have: [`parse ${errorKey(error)}`] }),
    onSuccess: (expr) => {
      const checked = checker.check(expr);
      return {
        id: found.id,
        want,
        have: [`type ${describe(checked.type)}`, ...pipe(checked.errors, Arr.map(errorKey))],
      };
    },
  });
};

/** Whether a case's actual result is not what actionlint recorded. */
const differs = (outcome: Outcome): boolean =>
  !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

/** Reads the case ids from the known failures list, dropping comments and blank lines. */
const knownIds = (text: string): readonly string[] =>
  pipe(
    Str.split("\n")(text),
    Arr.map((line) => Str.trim(Arr.headNonEmpty(Str.split(" #")(line)))),
    Arr.filter(Str.isNonEmpty),
  );

/**
 * Directory of the test file, where fixture paths are resolved from.
 * @hime5 fu4.test.actionlint-expressions.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Reads, unzips and decodes the recorded actionlint cases.
 * @hime5 fu4.test.actionlint-expressions.recorded
 */
const recorded = Effect.gen(function* recorded() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* here;
  const bytes = yield* fileSystem.readFile(path.join(dir, FIXTURE));
  const gzipped = new Blob([Uint8Array.from(bytes)]).stream();
  const text = yield* Effect.promise(() =>
    new Response(gzipped.pipeThrough(new DecompressionStream("gzip"))).text(),
  );
  return yield* Schema.decodeEffect(Recorded)(text);
});

/**
 * Runtime with the Node services the test reads fixtures through.
 * @hime5 fu4.test.actionlint-expressions.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("parses and checks every expression actionlint's tests check as actionlint does", () =>
  Effect.gen(function* matchesEveryExpression() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const { parses, checks } = yield* recorded;
    const knownText = yield* fileSystem.readFileString(path.join(dir, KNOWN));
    const known = knownIds(knownText);
    const outcomes = [
      ...pipe(parses, Arr.map(parseOutcome)),
      ...pipe(checks, Arr.map(checkOutcome)),
    ];
    const failing = pipe(outcomes, Arr.filter(differs));

    expect({
      unexpected: pipe(
        failing,
        Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
      ),
      fixed: pipe(
        known,
        Arr.filter(
          (id) =>
            !pipe(
              failing,
              Arr.some((outcome) => outcome.id === id),
            ),
        ),
      ),
    }).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));

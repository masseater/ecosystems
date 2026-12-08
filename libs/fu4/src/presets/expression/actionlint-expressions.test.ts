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

/** @hime5 fu4.test.actionlint-expressions.fixture */
const FIXTURE = "fixtures/actionlint/expressions.json.gz";

/** @hime5 fu4.test.actionlint-expressions.known-failures */
const KNOWN = "fixtures/actionlint/expressions-known-failures.txt";

/** @hime5 fu4.test.actionlint-expressions.dispatch-update */
const DISPATCH = "dispatchInputs";

/** @hime5 fu4.test.actionlint-expressions.inputs-update */
const INPUTS = "inputs";

/** @hime5 fu4.test.actionlint-expressions.next */
const NEXT = 1;

/** @hime5 fu4.test.actionlint-expressions.custom-functions */
const CUSTOM_FUNCTIONS = "not run: custom function signatures";

/** @hime5 fu4.test.actionlint-expressions.recorded-object */
interface RecordedObject {
  readonly kind: "object";
  readonly props: Readonly<Record<string, RecordedType>>;
  readonly mapped: RecordedType | null;
}

/** @hime5 fu4.test.actionlint-expressions.recorded-array */
interface RecordedArray {
  readonly kind: "array";
  readonly elem: RecordedType;
  readonly deref: boolean;
}

/** @hime5 fu4.test.actionlint-expressions.recorded-type */
type RecordedType =
  | { readonly kind: "any" | "null" | "number" | "bool" | "string" }
  | RecordedObject
  | RecordedArray;

/** @hime5 fu4.test.actionlint-expressions.lazy */
type Lazy = () => Schema.Codec<RecordedType>;

const objectMember = (lazy: Lazy): Schema.Codec<RecordedObject> =>
  Schema.Struct({
    kind: Schema.Literal("object"),
    props: Schema.Record(Schema.String, Schema.suspend(lazy)),
    mapped: Schema.NullOr(Schema.suspend(lazy)),
  });

const arrayMember = (lazy: Lazy): Schema.Codec<RecordedArray> =>
  Schema.Struct({
    kind: Schema.Literal("array"),
    elem: Schema.suspend(lazy),
    deref: Schema.Boolean,
  });

/** @hime5 fu4.test.actionlint-expressions.primitive-schema */
const PrimitiveSchema = Schema.Struct({
  kind: Schema.Literals(["any", "null", "number", "bool", "string"]),
});

const TypeSchema: Schema.Codec<RecordedType> = Schema.Union([
  PrimitiveSchema,
  objectMember(() => TypeSchema),
  arrayMember(() => TypeSchema),
]);

/** @hime5 fu4.test.actionlint-expressions.error-schema */
const ErrorSchema = Schema.Struct({
  message: Schema.String,
  line: Schema.Int,
  column: Schema.Int,
});

/** @hime5 fu4.test.actionlint-expressions.parse-schema */
const ParseSchema = Schema.Struct({
  id: Schema.String,
  src: Schema.String,
  error: Schema.NullOr(ErrorSchema),
});

/** @hime5 fu4.test.actionlint-expressions.update-schema */
const UpdateSchema = Schema.Struct({ name: Schema.String, type: TypeSchema });

/** @hime5 fu4.test.actionlint-expressions.check-schema */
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

type ParseCase = typeof ParseSchema.Type;

type CheckCase = typeof CheckSchema.Type;

type Update = typeof UpdateSchema.Type;

/** @hime5 fu4.test.actionlint-expressions.recorded-schema */
const Recorded = Schema.fromJsonString(
  Schema.Struct({ parses: Schema.Array(ParseSchema), checks: Schema.Array(CheckSchema) }),
);

/** @hime5 fu4.test.actionlint-expressions.outcome */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

const errorKey = ({
  message,
  line,
  column,
}: Pick<ExprError, "message" | "line" | "column">): string =>
  `${String(line)}:${String(column)} ${message}`;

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

const objectTypeOf = (recorded: RecordedType): ObjectType => {
  const type = typeOf(recorded);
  if (type.kind === "object") {
    return type;
  }
  return objectOf({})(Option.none());
};

const followsDispatch = (updates: readonly Update[], index: number): boolean =>
  pipe(
    Arr.get(updates, index - NEXT),
    Option.exists((before) => before.name === DISPATCH),
  );

/** @hime5 fu4.test.actionlint-expressions.updater */
type Updater = (checker: Checker) => (type: ObjectType) => void;

/** @hime5 fu4.test.actionlint-expressions.updaters */
const UPDATERS: Readonly<Record<string, Updater>> = {
  [DISPATCH]: (checker) => checker.updateDispatchInputs,
  [INPUTS]: (checker) => checker.updateInputs,
  secrets: (checker) => checker.updateSecrets,
};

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

const parseOutcome = (found: ParseCase): Outcome => ({
  id: found.id,
  want: pipe(Option.fromNullishOr(found.error), Option.map(errorKey), Option.toArray),
  have: Result.match(parse(found.src).result, {
    onFailure: (error) => [errorKey(error)],
    onSuccess: () => [],
  }),
});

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

const differs = (outcome: Outcome): boolean =>
  !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

const knownIds = (text: string): readonly string[] =>
  pipe(
    Str.split("\n")(text),
    Arr.map((line) => Str.trim(Arr.headNonEmpty(Str.split(" #")(line)))),
    Arr.filter(Str.isNonEmpty),
  );

/** @hime5 fu4.test.actionlint-expressions.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.actionlint-expressions.recorded */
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

/** @hime5 fu4.test.actionlint-expressions.services */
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

import {
  Array as Arr,
  Function as Fn,
  MutableRef,
  Option,
  Predicate,
  Record as Rec,
  pipe,
} from "effect";
import type { Expression, Node } from "tsrs/ast";
import { Checker, TypeFlags } from "tsrs/sync";
import type { AnyAPIRequestGenerator, API, Type, UnionType } from "tsrs/sync";

/** @hime5 repo-kit.memo-checker.method */
type Method = ((...args: readonly unknown[]) => unknown) & {
  readonly gen: (...args: readonly unknown[]) => AnyAPIRequestGenerator;
};

/** @hime5 repo-kit.memo-checker.memoized-methods */
const MEMOIZED_METHODS: ReadonlyMap<string, (checker: Checker) => unknown> = new Map<
  string,
  (checker: Checker) => unknown
>([
  ["getAliasedSymbol", (checker): unknown => checker.getAliasedSymbol],
  ["getAnyType", (checker): unknown => checker.getAnyType],
  ["getApparentType", (checker): unknown => checker.getApparentType],
  ["getBaseTypeOfLiteralType", (checker): unknown => checker.getBaseTypeOfLiteralType],
  ["getContextualType", (checker): unknown => checker.getContextualType],
  ["getDeclaredTypeOfSymbol", (checker): unknown => checker.getDeclaredTypeOfSymbol],
  ["getFullyQualifiedName", (checker): unknown => checker.getFullyQualifiedName],
  ["getIndexInfosOfType", (checker): unknown => checker.getIndexInfosOfType],
  ["getIndexTypeOfType", (checker): unknown => checker.getIndexTypeOfType],
  ["getNeverType", (checker): unknown => checker.getNeverType],
  ["getNullType", (checker): unknown => checker.getNullType],
  ["getParameterType", (checker): unknown => checker.getParameterType],
  ["getPropertiesOfType", (checker): unknown => checker.getPropertiesOfType],
  ["getPropertyOfType", (checker): unknown => checker.getPropertyOfType],
  ["getResolvedSignature", (checker): unknown => checker.getResolvedSignature],
  ["getSignaturesOfType", (checker): unknown => checker.getSignaturesOfType],
  ["getSymbolAtLocation", (checker): unknown => checker.getSymbolAtLocation],
  ["getTypeAtLocation", (checker): unknown => checker.getTypeAtLocation],
  ["getTypeFromTypeNode", (checker): unknown => checker.getTypeFromTypeNode],
  ["getTypeOfSymbol", (checker): unknown => checker.getTypeOfSymbol],
  ["getTypeOfSymbolAtLocation", (checker): unknown => checker.getTypeOfSymbolAtLocation],
  ["getUndefinedType", (checker): unknown => checker.getUndefinedType],
  ["getUnknownType", (checker): unknown => checker.getUnknownType],
  ["isArrayLikeType", (checker): unknown => checker.isArrayLikeType],
  ["isTypeAssignableTo", (checker): unknown => checker.isTypeAssignableTo],
]);

/** @hime5 repo-kit.memo-checker.bulk-methods */
const BULK_METHODS: ReadonlySet<string> = new Set([
  "getSymbolAtLocation",
  "getTypeAtLocation",
  "getTypeOfSymbol",
]);

/** @hime5 repo-kit.memo-checker.primitive-keyed-methods */
const PRIMITIVE_KEYED_METHODS: ReadonlySet<string> = new Set([
  "getPropertyOfType",
  "isArrayLikeType",
]);

/** @hime5 repo-kit.memo-checker.primitive-classes */
const PRIMITIVE_CLASSES: readonly (readonly [string, (type: Type) => boolean])[] = [
  ["string", (type): boolean => type.isStringLiteralType() || type.flags === TypeFlags.String],
  ["number", (type): boolean => type.isNumberLiteralType() || type.flags === TypeFlags.Number],
  ["symbol", (type): boolean => type.flags === TypeFlags.ESSymbol],
];

/** @hime5 repo-kit.memo-checker.batch-size */
const BATCH_SIZE = 1000;

/** @hime5 repo-kit.memo-checker.argument-separator */
const SEPARATOR = "|";

/** @hime5 repo-kit.memo-checker.first-identity */
const FIRST_IDENTITY = 1;

/** @hime5 repo-kit.memo-checker.prefetch */
export interface Prefetch {
  readonly typesAt: (nodes: readonly Node[]) => readonly Type[];
  readonly ahead: (method: string, argLists: readonly (readonly unknown[])[]) => void;
  readonly unionMembers: (types: readonly Type[]) => void;
  readonly symbolsAt: (nodes: readonly Node[]) => void;
  readonly contextualTypes: (nodes: readonly Expression[]) => void;
  readonly resolvedSignatures: (nodes: readonly Node[]) => void;
}

/** @hime5 repo-kit.memo-checker.no-prefetch */
const NO_PREFETCH: Prefetch = {
  typesAt: (): readonly Type[] => [],
  ahead: Fn.constVoid,
  unionMembers: Fn.constVoid,
  symbolsAt: Fn.constVoid,
  contextualTypes: Fn.constVoid,
  resolvedSignatures: Fn.constVoid,
};

/** @hime5 repo-kit.memo-checker.prefetches */
const PREFETCHES = new WeakMap<Checker, Prefetch>();

/** @hime5 repo-kit.memo-checker.identities */
const IDENTITIES = new WeakMap<object, number>();

/** @hime5 repo-kit.memo-checker.identity-counter */
const IDENTITY_COUNTER = MutableRef.make(FIRST_IDENTITY);

const identityOf = (value: object): number =>
  IDENTITIES.getOrInsertComputed(value, () => MutableRef.getAndIncrement(IDENTITY_COUNTER));

const primitiveClassOf = (argument: unknown): Option.Option<string> =>
  pipe(
    Option.liftPredicate(
      argument,
      (value): value is Type =>
        Predicate.hasProperty(value, "flags") &&
        Predicate.hasProperty(value, "isStringLiteralType") &&
        Predicate.hasProperty(value, "isNumberLiteralType"),
    ),
    Option.flatMap((type) =>
      pipe(
        PRIMITIVE_CLASSES,
        Arr.findFirst(([, matches]) => matches(type)),
      ),
    ),
    Option.map(([name]) => name),
  );

const partOf = (argument: unknown): string => {
  if (typeof argument === "object" && argument !== null) {
    return `#${identityOf(argument)}`;
  }
  return `${typeof argument}:${String(argument)}`;
};

const keyOf = (args: readonly unknown[]): string =>
  pipe(args, Arr.map(partOf), Arr.join(SEPARATOR));

const primitiveKeyOf = (args: readonly unknown[]): string =>
  Arr.matchLeft(args, {
    onEmpty: () => keyOf(args),
    onNonEmpty: (first, rest) =>
      Option.match(primitiveClassOf(first), {
        onNone: () => keyOf(args),
        onSome: (name) =>
          pipe([`primitive:${name}`, ...pipe(rest, Arr.map(partOf))], Arr.join(SEPARATOR)),
      }),
  });

/** @hime5 repo-kit.memo-checker.memo */
interface Memo {
  readonly name: string;
  readonly original: Method;
  readonly key: (args: readonly unknown[]) => string;
  readonly has: (args: readonly unknown[]) => boolean;
  readonly get: (args: readonly unknown[]) => unknown;
  readonly set: (args: readonly unknown[], value: unknown) => void;
  readonly through: (args: readonly unknown[]) => unknown;
}

const keyFunctionOf = (name: string): ((args: readonly unknown[]) => string) => {
  if (PRIMITIVE_KEYED_METHODS.has(name)) {
    return primitiveKeyOf;
  }
  return keyOf;
};

const memoOf = (name: string, original: Method): Memo => {
  const cache = new Map<string, unknown>();
  const keyFor = keyFunctionOf(name);
  return {
    name,
    original,
    key: keyFor,
    has: (args): boolean => cache.has(keyFor(args)),
    get: (args): unknown => cache.get(keyFor(args)),
    set: (args, value): void => {
      cache.set(keyFor(args), value);
    },
    through: (args): unknown => cache.getOrInsertComputed(keyFor(args), () => original(...args)),
  };
};

const bulkCall = (memo: Memo, items: readonly unknown[]): readonly unknown[] => {
  const missing = pipe(
    items,
    Arr.filter((item) => !memo.has([item])),
    Arr.dedupeWith((left, right) => left === right),
  );
  if (Arr.isReadonlyArrayNonEmpty(missing)) {
    const results = memo.original(missing);
    if (Arr.isArray(results)) {
      for (const [index, item] of missing.entries()) {
        memo.set([item], results[index]);
      }
    }
  }
  return pipe(
    items,
    Arr.map((item) => memo.get([item])),
  );
};

const wrapperOf =
  (memo: Memo) =>
  (...args: readonly unknown[]): unknown => {
    const [first] = args;
    if (BULK_METHODS.has(memo.name) && Arr.isArray(first)) {
      return bulkCall(memo, first);
    }
    return memo.through(args);
  };

const missingCalls = (
  memo: Memo,
  argLists: readonly (readonly unknown[])[],
): readonly (readonly unknown[])[] => {
  const unique = new Map<string, readonly unknown[]>();
  for (const args of argLists) {
    if (!memo.has(args)) {
      unique.getOrInsert(memo.key(args), args);
    }
  }
  return [...unique.values()];
};

const batchedCalls = (
  api: API,
  memo: Memo,
  calls: readonly (readonly unknown[])[],
): readonly (readonly [readonly unknown[], unknown])[] => {
  const results: readonly unknown[] = api.batch(
    ...pipe(
      calls,
      Arr.map((args) => memo.original.gen(...args)),
    ),
  );
  return Arr.zip(calls, results);
};

const singles = (nodes: readonly Node[]): readonly (readonly unknown[])[] =>
  pipe(
    nodes,
    Arr.map((node): readonly unknown[] => [node]),
  );

const memosOf = (checker: Checker): ReadonlyMap<string, Memo> =>
  new Map(
    pipe(
      [...MEMOIZED_METHODS],
      Arr.flatMap(([name, accessor]) => {
        const original = Option.liftPredicate(accessor(checker), (value): value is Method =>
          Predicate.isFunction(value),
        );
        return pipe(
          Option.toArray(original),
          Arr.map((method): readonly [string, Memo] => [name, memoOf(name, method)]),
        );
      }),
    ),
  );

const unionMembersAhead =
  (api: API) =>
  (types: readonly Type[]): void => {
    const unions = new Set(
      pipe(
        types,
        Arr.filter((type): type is UnionType => type.isUnionType()),
      ),
    );
    for (const chunk of Arr.chunksOf([...unions], BATCH_SIZE)) {
      api.batch(
        ...pipe(
          chunk,
          Arr.map((union) => union.getTypes.gen()),
        ),
      );
    }
  };

const prefetchOver = (api: API, memos: ReadonlyMap<string, Memo>, derived: Checker): Prefetch => {
  const ahead = (name: string, argLists: readonly (readonly unknown[])[]): void => {
    for (const memo of Option.toArray(Option.fromUndefinedOr(memos.get(name)))) {
      for (const chunk of Arr.chunksOf(missingCalls(memo, argLists), BATCH_SIZE)) {
        for (const [args, result] of batchedCalls(api, memo, chunk)) {
          memo.set(args, result);
        }
      }
    }
  };
  const batched =
    (name: string) =>
    (nodes: readonly Node[]): void => {
      ahead(name, singles(nodes));
    };
  return {
    typesAt: (nodes) =>
      pipe(
        Arr.chunksOf(nodes, BATCH_SIZE),
        Arr.flatMap((chunk) => derived.getTypeAtLocation(chunk)),
      ),
    ahead,
    unionMembers: unionMembersAhead(api),
    symbolsAt: (nodes): void => {
      for (const chunk of Arr.chunksOf(nodes, BATCH_SIZE)) {
        derived.getSymbolAtLocation(chunk);
      }
    },
    contextualTypes: batched("getContextualType"),
    resolvedSignatures: batched("getResolvedSignature"),
  };
};

/** @internal */
export const memoizedChecker = (api: API, checker: Checker): Checker => {
  const memos = memosOf(checker);
  const descriptors: PropertyDescriptorMap = Rec.fromEntries(
    pipe(
      [...memos],
      Arr.map(([name, memo]): readonly [string, PropertyDescriptor] => [
        name,
        { value: Object.assign(wrapperOf(memo), { gen: memo.original.gen }) },
      ]),
    ),
  );
  const derived: unknown = Object.create(checker, descriptors);
  if (!(derived instanceof Checker)) {
    return checker;
  }
  PREFETCHES.set(derived, prefetchOver(api, memos, derived));
  return derived;
};

export const prefetchOf = (checker: Checker): Prefetch =>
  pipe(
    Option.fromUndefinedOr(PREFETCHES.get(checker)),
    Option.getOrElse(() => NO_PREFETCH),
  );

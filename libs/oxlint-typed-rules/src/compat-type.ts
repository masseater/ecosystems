import { Array as Arr, BigInt as BigInt_, Match, Option, Predicate, pipe } from "effect";
import type {
  Project,
  Signature as NativeSignature,
  Type as NativeType,
  TypeFlags,
  UnionOrIntersectionType,
} from "tsrs/sync";

import { CompatSymbol } from "./compat-symbol.ts";

/** Bigint literal value in the form the compiler API reports, as a sign and decimal digits. */
export interface PseudoBigInt {
  readonly negative: boolean;
  readonly base10Value: string;
}

/** Value carried by a literal type. */
export type LiteralValue = string | number | boolean | PseudoBigInt;

/**
 * Bigint against which a literal is compared to find its sign.
 * @hime5 oxlint-typed-rules.compat-type.zero
 */
const ZERO = 0n;

/** Converts a bigint literal to the sign and digits form of the compiler API. */
const pseudoBigInt = (value: bigint): PseudoBigInt => ({
  negative: value < ZERO,
  base10Value: BigInt_.abs(value).toString(),
});

/** Reads the value of a literal type, if the type is one. */
const literalValueOf = (native: NativeType): Option.Option<LiteralValue> =>
  Option.liftPredicate(native, (type) => type.isLiteralType()).pipe(
    Option.map(({ value }) =>
      Match.value(value).pipe(
        Match.when(Predicate.isBigInt, pseudoBigInt),
        Match.orElse((primitive) => primitive),
      ),
    ),
  );

/** Tells whether a type is made of member types. */
const isUnionOrIntersection = (type: NativeType): type is UnionOrIntersectionType =>
  type.isUnionType() || type.isIntersectionType();

/** Lists the member types of a union or intersection, or none for other types. */
const constituentsOf = (native: NativeType): readonly NativeType[] =>
  Option.liftPredicate(native, isUnionOrIntersection).pipe(
    Option.map((type) => type.getTypes()),
    Option.getOrElse((): readonly NativeType[] => []),
  );

/** Call signature surface that typed lint rules expect. */
export interface CompatSignature {
  readonly native: NativeSignature;
  readonly getReturnType: () => CompatType;
}

/**
 * Type members that rules written for the TypeScript compiler API read, which the tsrs adapter
 * provides.
 */
export interface LegacyType {
  readonly symbol: CompatSymbol | undefined;
  readonly aliasSymbol: CompatSymbol | undefined;
  readonly types: readonly CompatType[];
  readonly getSymbol: () => CompatSymbol | undefined;
  readonly getProperty: (name: string) => CompatSymbol | undefined;
  readonly getProperties: () => readonly CompatSymbol[];
  readonly getCallSignatures: () => readonly CompatSignature[];
}

export class CompatType implements LegacyType {
  static readonly #interned = new WeakMap<NativeType, CompatType>();

  public readonly native: NativeType;

  public readonly flags: TypeFlags;

  public readonly intrinsicName: string | undefined;

  public readonly value: LiteralValue | undefined;

  public readonly isUnion: () => boolean;

  public readonly isLiteral: () => boolean;

  public readonly isStringLiteral: () => boolean;

  public readonly isNumberLiteral: () => boolean;

  readonly #project: Project;

  #symbol: Option.Option<CompatSymbol | undefined> = Option.none();

  #aliasSymbol: Option.Option<CompatSymbol | undefined> = Option.none();

  #types: readonly CompatType[] | undefined;

  private constructor(project: Project, native: NativeType) {
    this.#project = project;
    this.native = native;
    this.flags = native.flags;
    this.intrinsicName = Option.liftPredicate(native, (type) => type.isIntrinsicType()).pipe(
      Option.map(({ intrinsicName }) => intrinsicName),
      Option.getOrUndefined,
    );
    this.value = Option.getOrUndefined(literalValueOf(native));
    this.isUnion = native.isUnionType.bind(native);
    this.isLiteral = native.isLiteralType.bind(native);
    this.isStringLiteral = native.isStringLiteralType.bind(native);
    this.isNumberLiteral = native.isNumberLiteralType.bind(native);
  }

  public static intern(project: Project, native: NativeType): CompatType {
    return CompatType.#interned.getOrInsertComputed(native, () => new CompatType(project, native));
  }

  public static optional(project: Project, native: NativeType | undefined): CompatType | undefined {
    return Option.fromNullishOr(native).pipe(
      Option.map((type) => CompatType.intern(project, type)),
      Option.getOrUndefined,
    );
  }

  public get symbol(): CompatSymbol | undefined {
    const { native } = this;
    const project = this.#project;
    this.#symbol = Option.orElse(this.#symbol, () =>
      Option.some(CompatSymbol.optional(project, native.getSymbol())),
    );
    return Option.getOrUndefined(this.#symbol);
  }

  public get aliasSymbol(): CompatSymbol | undefined {
    const { native } = this;
    const project = this.#project;
    this.#aliasSymbol = Option.orElse(this.#aliasSymbol, () =>
      Option.some(CompatSymbol.optional(project, native.getAliasSymbol())),
    );
    return Option.getOrUndefined(this.#aliasSymbol);
  }

  public get types(): readonly CompatType[] {
    const project = this.#project;
    this.#types ??= pipe(
      constituentsOf(this.native),
      Arr.map((member) => CompatType.intern(project, member)),
    );
    return this.#types;
  }

  public readonly getSymbol = (): CompatSymbol | undefined => this.symbol;

  public readonly getProperty = (name: string): CompatSymbol | undefined =>
    CompatSymbol.optional(this.#project, this.native.getProperty(name));

  public readonly getProperties = (): readonly CompatSymbol[] => {
    const project = this.#project;
    return pipe(
      this.native.getProperties(),
      Arr.map((property) => CompatSymbol.intern(project, property)),
    );
  };

  public readonly getCallSignatures = (): readonly CompatSignature[] => {
    const project = this.#project;
    return pipe(
      this.native.getCallSignatures(),
      Arr.map((signature): CompatSignature => ({
        native: signature,
        getReturnType: () => CompatType.intern(project, signature.getReturnType()),
      })),
    );
  };
}

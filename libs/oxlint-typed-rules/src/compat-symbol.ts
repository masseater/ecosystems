import { Array as Arr, Option, pipe } from "effect";
import type { Node } from "tsrs/ast";
import type { NodeHandle, Project, Symbol as NativeSymbol, SymbolFlags } from "tsrs/sync";

const resolveAll = (project: Project, handles: readonly NodeHandle[]): readonly Node[] =>
  pipe(
    handles,
    Arr.flatMap((handle) => Option.fromNullishOr(handle.resolve(project)).pipe(Option.toArray)),
  );

/** @hime5 oxlint-typed-rules.compat-symbol.legacy-symbol */
export interface LegacySymbol {
  readonly getName: () => string;
  readonly getDeclarations: () => readonly Node[];
}

export class CompatSymbol implements LegacySymbol {
  static readonly #interned = new WeakMap<NativeSymbol, CompatSymbol>();

  public readonly native: NativeSymbol;

  public readonly flags: SymbolFlags;

  public readonly name: string;

  readonly #project: Project;

  #declarations: readonly Node[] | undefined;

  private constructor(project: Project, native: NativeSymbol) {
    this.#project = project;
    this.native = native;
    this.flags = native.flags;
    this.name = native.name;
  }

  public static intern(project: Project, native: NativeSymbol): CompatSymbol {
    return CompatSymbol.#interned.getOrInsertComputed(
      native,
      () => new CompatSymbol(project, native),
    );
  }

  public static optional(
    project: Project,
    native: NativeSymbol | undefined,
  ): CompatSymbol | undefined {
    return Option.fromNullishOr(native).pipe(
      Option.map((symbol) => CompatSymbol.intern(project, symbol)),
      Option.getOrUndefined,
    );
  }

  public get declarations(): readonly Node[] {
    this.#declarations ??= resolveAll(this.#project, this.native.declarations);
    return this.#declarations;
  }

  public readonly getName = (): string => this.name;

  public readonly getDeclarations = (): readonly Node[] => this.declarations;
}

/** Where a node sits in the expression source, with the raw text it covers. */
export interface Origin {
  readonly start: number;
  readonly end: number;
  readonly raw: string;
}

/** A constant written in an expression: a number, string, boolean or null. */
export type Literal =
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "string"; readonly value: string }
  | { readonly kind: "boolean"; readonly value: boolean }
  | { readonly kind: "null" };

/** Logical, equality and ordering operators of GitHub Actions expressions. */
export type BinaryOp = "and" | "or" | "eq" | "neq" | "gt" | "ge" | "lt" | "le";

/** Built-in functions GitHub Actions expressions can call, in lowercase. */
export type FunctionName =
  | "contains"
  | "startswith"
  | "endswith"
  | "format"
  | "join"
  | "tojson"
  | "fromjson"
  | "hashfiles"
  | "case"
  | "success"
  | "always"
  | "cancelled"
  | "failure";

/** A node of a parsed GitHub Actions expression. */
export type Expr =
  | { readonly type: "literal"; readonly literal: Literal }
  | { readonly type: "star" }
  | { readonly type: "call"; readonly func: FunctionName; readonly args: readonly Spanned[] }
  | { readonly type: "identifier"; readonly name: string }
  | { readonly type: "index"; readonly inner: Spanned }
  | { readonly type: "context"; readonly parts: readonly Spanned[] }
  | {
      readonly type: "binary";
      readonly lhs: Spanned;
      readonly op: BinaryOp;
      readonly rhs: Spanned;
    }
  | { readonly type: "not"; readonly inner: Spanned };

/** An expression node together with its location in the source. */
export interface Spanned {
  readonly origin: Origin;
  readonly expr: Expr;
}

/** A dotted or indexed reference into a context such as github or secrets. */
export type ContextExpr = Extract<Expr, { readonly type: "context" }>;

/** A value an Actions expression can produce at runtime, with JSON-like kinds. */
export type Evaluation =
  | { readonly type: "string"; readonly value: string }
  | { readonly type: "number"; readonly value: number }
  | { readonly type: "boolean"; readonly value: boolean }
  | { readonly type: "null" }
  | { readonly type: "array"; readonly items: readonly Evaluation[] }
  | { readonly type: "object"; readonly entries: ReadonlyMap<string, Evaluation> };

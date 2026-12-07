export { checkerOf } from "./checker.ts";
export type { Checker } from "./checker.ts";
export { isConstant } from "./functions.ts";
export { parse } from "./parser.ts";
export { assignable } from "./assign.ts";
export { merge, mergeAll } from "./merge.ts";
export {
  ANY,
  BOOL,
  NULL,
  NUMBER,
  STRING,
  arrayOf,
  describe,
  loose,
  mapOf,
  strict,
} from "./types.ts";
export type { ExprType, ObjectType } from "./types.ts";
export type { Expr, ExprError } from "./ast.ts";

import { Option, String as Str } from "effect";

import { bearerToken } from "#/http/index.ts";
import { below, toPosix } from "#/path/index.ts";

/** @hime5 quinvaro.test.skill-tasks.bearer */
const BEARER = "Bearer ";

/** @hime5 quinvaro.test.skill-tasks.path-solutions */
export const PATH_SOLUTIONS = {
  correct: (root: string, file: string): boolean =>
    Option.isSome(below(toPosix(root))(toPosix(file))) || toPosix(root) === toPosix(file),
  startsWith: (root: string, file: string): boolean => Str.startsWith(toPosix(root))(toPosix(file)),
} as const;

/** @hime5 quinvaro.test.skill-tasks.token-solutions */
export const TOKEN_SOLUTIONS = {
  correct: (request: Request): Option.Option<string> => bearerToken(request),
  replace: (request: Request): Option.Option<string> =>
    Option.map(Option.fromNullishOr(request.headers.get("authorization")), Str.replace(BEARER, "")),
} as const;

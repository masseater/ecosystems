import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

import { conditionBare } from "#/presets/audit-workflows/bare.ts";
import { parseBare } from "#/presets/audit-workflows/expressions.ts";
import { matchesPattern } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Expr, Literal, Spanned } from "#/presets/expression-tree/index.ts";

/** Expression node holding a constant value. */
type LiteralExpr = Extract<Expr, { readonly type: "literal" }>;

/** Expression node combining two operands with an operator. */
type BinaryExpr = Extract<Expr, { readonly type: "binary" }>;

/**
 * Result of searching an expression: the spoofable comparison found, and whether it decides the
 * whole condition.
 */
interface Walk {
  readonly found: Option.Option<Spanned>;
  readonly dominating: boolean;
}

/** Searches an expression, given whether the enclosing position decides the condition. */
type Walker = (dominating: boolean) => (spanned: Spanned) => Walk;

/** Searches both operands of a binary expression and keeps the first finding. */
type Both = (dominating: boolean) => (lhs: Spanned, rhs: Spanned) => Walk;

/**
 * Contexts holding the login of the actor who triggered a run, which another user can make look
 * like a bot.
 * @hime5 fu4.bot-conditions-walk.name-contexts
 */
const NAME_CONTEXTS = Arr.map(["github.actor", "github.triggering_actor"], matchesPattern);

/**
 * Contexts holding the numeric id of the triggering actor.
 * @hime5 fu4.bot-conditions-walk.id-contexts
 */
const ID_CONTEXTS = Arr.map(["github.actor_id"], matchesPattern);

/**
 * Account ids of well-known bots such as Dependabot, which a condition may compare the actor id
 * with.
 * @hime5 fu4.bot-conditions-walk.bot-ids
 */
const BOT_IDS = new Set(["29110", "49699333", "27856297", "29139614"]);

/**
 * Suffix that marks a GitHub App bot login.
 * @hime5 fu4.bot-conditions-walk.bot-suffix
 */
const BOT_SUFFIX = "[bot]";

/** Text a constant compares as, as GitHub converts it for equality. */
const literalText = (literal: Literal): string => {
  if (literal.kind === "string") {
    return literal.value;
  }
  if (literal.kind === "null") {
    return "null";
  }
  return String(literal.value);
};

/** Tells whether a context matches any of the given patterns. */
const anyMatches =
  (tests: readonly ((context: ContextExpr) => boolean)[]) =>
  (context: ContextExpr): boolean =>
    pipe(
      tests,
      Arr.some((test) => test(context)),
    );

/**
 * Tells whether comparing an actor context with a constant checks for a bot in a way a pull request
 * author can trigger.
 */
const isSpoofable = (context: ContextExpr, literal: Literal): boolean => {
  const text = literalText(literal);
  return (
    (anyMatches(NAME_CONTEXTS)(context) && pipe(text, Str.endsWith(BOT_SUFFIX))) ||
    (anyMatches(ID_CONTEXTS)(context) && BOT_IDS.has(text))
  );
};

/** Context reference an expression is, if it is one. */
const contextOf = (spanned: Spanned): Option.Option<ContextExpr> =>
  Option.liftPredicate(spanned.expr, (expr): expr is ContextExpr => expr.type === "context");

/** Constant an expression is, if it is one. */
const literalOf = (spanned: Spanned): Option.Option<Literal> =>
  pipe(
    Option.liftPredicate(spanned.expr, (expr): expr is LiteralExpr => expr.type === "literal"),
    Option.map((expr) => expr.literal),
  );

/**
 * Whether a context compared with a constant is a spoofable bot check, when the operands are of
 * those kinds.
 */
const spoofPair = (context: Spanned, literal: Spanned): Option.Option<boolean> =>
  pipe(contextOf(context), Option.zipWith(literalOf(literal), isSpoofable));

/** Search result with no finding. */
const nothing = (dominating: boolean): Walk => ({ found: Option.none(), dominating });

/** Combines two search results, keeping the left finding first. */
const either =
  (dominating: boolean) =>
  (left: Walk, right: Walk): Walk => ({
    found: Option.orElse(left.found, () => right.found),
    dominating,
  });

/** Searches child expressions such as call arguments, whose findings never decide the condition. */
const firstOf =
  (walk: Walker) =>
  (dominating: boolean) =>
  (children: readonly Spanned[]): Walk => {
    if (Arr.isReadonlyArrayEmpty(children)) {
      return nothing(dominating);
    }
    const inner = walk(false);
    return { found: Arr.findFirst(children, (child) => inner(child).found), dominating: false };
  };

/** Searches an equality, reporting it when it compares an actor context with a bot name or id. */
const equality =
  (both: Both) =>
  (spanned: Spanned) =>
  ({ lhs, rhs }: BinaryExpr): Walk => {
    if (Option.isNone(contextOf(lhs)) && Option.isNone(contextOf(rhs))) {
      return nothing(true);
    }
    const pair = pipe(
      spoofPair(lhs, rhs),
      Option.orElse(() => spoofPair(rhs, lhs)),
    );
    return Option.match(pair, {
      onNone: () => both(true)(lhs, rhs),
      onSome: (spoofable) => ({
        found: Option.liftPredicate(spanned, () => spoofable),
        dominating: true,
      }),
    });
  };

/**
 * Searches a binary expression, keeping dominance through or and losing it through other operators.
 */
const binary =
  (both: Both) =>
  (spanned: Spanned) =>
  (expr: BinaryExpr): Walk => {
    if (expr.op === "or") {
      return both(true)(expr.lhs, expr.rhs);
    }
    if (expr.op !== "eq") {
      return both(false)(expr.lhs, expr.rhs);
    }
    return equality(both)(spanned)(expr);
  };

/** Searches a condition expression for a spoofable bot check. */
const walk: Walker = (dominating) => (spanned) => {
  const both: Both = (inner) => (lhs, rhs) => either(inner)(walk(inner)(lhs), walk(inner)(rhs));
  const children = firstOf(walk)(dominating);
  return Match.value(spanned.expr).pipe(
    Match.discriminatorsExhaustive("type")({
      literal: () => nothing(dominating),
      star: () => nothing(dominating),
      identifier: () => nothing(dominating),
      call: (expr) => children(expr.args),
      context: (expr) => children(expr.parts),
      index: (expr) => walk(dominating)(expr.inner),
      not: (expr) => walk(false)(expr.inner),
      binary: binary(both)(spanned),
    }),
  );
};

/** Spoofable bot check found in a condition, with whether it alone decides the condition. */
export interface Spoof {
  readonly raw: string;
  readonly dominating: boolean;
}

/** Turns a search result into the found check's source text. */
const spoofsOf = ({ found, dominating }: Walk): readonly Spoof[] =>
  found.pipe(
    Option.toArray,
    Arr.map((expr) => ({ raw: expr.origin.raw, dominating })),
  );

/** Finds spoofable bot checks in an if condition, parsed with or without the expression wrapper. */
export const spoofsIn = (raw: string): readonly Spoof[] =>
  pipe(parseBare(conditionBare(raw)), Option.toArray, Arr.map(walk(true)), Arr.flatMap(spoofsOf));

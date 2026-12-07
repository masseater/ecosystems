import { Option, Predicate, Record, pipe } from "effect";
import type { Context, CreateRule, RuleMeta, Visitor } from "vite-plus/lint/plugins";

import { lazily } from "#/memo.ts";
import { programFor } from "#/program.ts";

import { createParserServices } from "./parser-services.ts";
import type { ParserServices } from "./parser-services.ts";

/**
 * Source code of an oxlint rule context extended with the TypeScript parser services, when a
 * program could be built for the file.
 */
export type TypedSourceCode = Context["sourceCode"] & {
  readonly parserServices: ParserServices | undefined;
};

/**
 * Oxlint rule context whose source code carries TypeScript parser services, as typescript-eslint
 * rules expect.
 */
export type TypedContext = Omit<Context, "sourceCode"> & { readonly sourceCode: TypedSourceCode };

/**
 * Lint rule written against a context with TypeScript parser services, such as a typescript-eslint
 * rule.
 */
export interface TypedRule {
  readonly meta: RuleMeta;
  readonly create: (context: TypedContext) => Visitor;
}

/** Recognizes a value exported by a plugin as a rule that has metadata and a create function. */
export const isTypedRule = <Rule>(rule: Rule): rule is Rule & TypedRule =>
  Predicate.hasProperty(rule, "meta") &&
  Predicate.hasProperty(rule, "create") &&
  Predicate.isFunction(rule.create);

/** Recognizes a context built here as one whose source code exposes parser services. */
const isTypedContext = (value: unknown): value is TypedContext =>
  Predicate.hasProperty(value, "report") &&
  Predicate.hasProperty(value, "sourceCode") &&
  Predicate.hasProperty(value.sourceCode, "parserServices");

/**
 * Creates an object that inherits everything from a prototype and adds one enumerable property, so
 * the oxlint context can be extended without copying it.
 */
const inheriting = (
  prototype: object,
  name: string,
  descriptor: Readonly<PropertyDescriptor>,
): unknown => Object.create(prototype, { [name]: { ...descriptor, enumerable: true } });

/**
 * Builds the parser services for the linted file from the TypeScript program that holds its current
 * text, if there is one.
 */
const parserServicesOf = (context: Context): Option.Option<ParserServices> =>
  programFor({ fileName: context.filename, text: context.sourceCode.text }).pipe(
    Option.flatMap((program) =>
      Option.fromNullishOr(program.getSourceFile(context.filename)).pipe(
        Option.map((sourceFile) => createParserServices({ context, program, sourceFile })),
      ),
    ),
  );

/** Wraps an oxlint context so its source code answers parserServices from the given getter. */
const withParserServices = (
  context: Context,
  parserServices: () => ParserServices | undefined,
): TypedContext => {
  const sourceCode = inheriting(context.sourceCode, "parserServices", { get: parserServices });
  return Option.liftPredicate(
    inheriting(context, "sourceCode", { value: sourceCode }),
    isTypedContext,
  ).pipe(Option.getOrThrowWith(() => new TypeError("The rule context has no source code.")));
};

/**
 * Adapts a rule that needs type information to oxlint, skipping the file when no TypeScript program
 * covers it.
 */
export const withTypeInformation = (rule: TypedRule): CreateRule => ({
  meta: rule.meta,
  create: (context) =>
    parserServicesOf(context).pipe(
      Option.map((parserServices) =>
        rule.create(withParserServices(context, () => parserServices)),
      ),
      Option.getOrElse(() => ({})),
    ),
});

/**
 * Adapts a rule to oxlint that runs on every file and builds parser services only when it asks for
 * them, leaving them undefined without a program.
 */
export const withOptionalTypeInformation = (rule: TypedRule): CreateRule => ({
  meta: rule.meta,
  create: (context) =>
    rule.create(
      withParserServices(
        context,
        lazily(() => Option.getOrUndefined(parserServicesOf(context))),
      ),
    ),
});

/**
 * Adapts every rule of a plugin to oxlint, giving each the TypeScript parser services it requires.
 */
export const typedRules = (
  rules: Record.ReadonlyRecord<string, unknown>,
): Record.ReadonlyRecord<string, CreateRule> =>
  pipe(rules, Record.filter(isTypedRule), Record.map(withTypeInformation));

/**
 * Adapts every rule of a plugin to oxlint so that each runs even where no TypeScript program is
 * available.
 */
export const optionallyTypedRules = (
  rules: Record.ReadonlyRecord<string, unknown>,
): Record.ReadonlyRecord<string, CreateRule> =>
  pipe(rules, Record.filter(isTypedRule), Record.map(withOptionalTypeInformation));

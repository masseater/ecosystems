import { Access, Rules, Zone } from "@alchemy.run/cloudflare";
import { Stack, isResourceOfType } from "alchemy";
import {
  Array as Arr,
  Effect,
  Match,
  Option,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

/** The resource prefix of an app together with the stack check that enforces it. */
export type AppNamed = Readonly<{
  prefix: string;
  requireAppPrefix: Effect.Effect<readonly string[], never, Stack>;
}>;

/** Reads the name field from a resource's props when it has one. */
const decodeNamed = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }));

/**
 * Tells whether a resource takes its name from the account, such as a zone's domain or an Access
 * team, so no app prefix applies.
 */
const namedByAccount = (resource: unknown): boolean =>
  isResourceOfType(resource, Zone.Zone.Type) ||
  isResourceOfType(resource, Access.Organization.Type);

/**
 * Prefix for resources whose names allow only underscores, such as IP lists, built from the app
 * name with hyphens replaced.
 */
const envPrefixOf = (appName: string): string => `${pipe(appName, Str.replaceAll("-", "_"))}_`;

/** Prefix a resource's name must start with, or none for resources named by the account. */
const prefixOf = (resource: unknown, appName: string): Option.Option<string> =>
  Match.value(resource).pipe(
    Match.when(namedByAccount, () => Option.none<string>()),
    Match.when(Rules.isList, () => Option.some(envPrefixOf(appName))),
    Match.orElse(() => Option.some(`${appName}-`)),
  );

/** Lists a resource as an offender when its name lacks the prefix required for its kind. */
const describeUnprefixed = (
  resource: Readonly<{ FQN: string; Props: unknown }>,
  appName: string,
): readonly string[] =>
  pipe(
    Option.all({ prefix: prefixOf(resource, appName), named: decodeNamed(resource.Props) }),
    Option.filter(({ prefix, named }) => !Str.startsWith(prefix)(named.name)),
    Option.map(({ named }) => `${resource.FQN}: ${named.name}`),
    Option.toArray,
  );

/**
 * Builds the prefix of an app and an Alchemy stack check that dies when the stack or any resource
 * is not named after the app.
 */
export const appNamed = (appName: string): AppNamed => {
  const prefix = `${appName}-`;
  const requireAppPrefix = Effect.gen(function* requireAppPrefix() {
    const { name, resources } = yield* Stack;
    const offenders = [
      ...Arr.filter([`Stack: ${name}`], () => name !== appName),
      ...pipe(
        Rec.values(resources),
        Arr.flatMap((resource) => describeUnprefixed(resource, appName)),
      ),
    ];
    if (Arr.isReadonlyArrayNonEmpty(offenders)) {
      return yield* Effect.die(
        new Error(
          `Alchemy のスタック名は "${appName}"、リソース名は "${prefix}"（Rules.List は "${envPrefixOf(appName)}"、Zone はドメイン、Access.Organization はチーム名そのもの）で始める: ${Arr.join(offenders, ", ")}`,
        ),
      );
    }
    return offenders;
  });
  return { prefix, requireAppPrefix };
};

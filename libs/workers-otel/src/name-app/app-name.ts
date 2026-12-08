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

/** @hime5 workers-otel.app-name.app-named */
export type AppNamed = Readonly<{
  prefix: string;
  requireAppPrefix: Effect.Effect<readonly string[], never, Stack>;
}>;

const decodeNamed = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }));

const namedByAccount = (resource: unknown): boolean =>
  isResourceOfType(resource, Zone.Zone.Type) ||
  isResourceOfType(resource, Access.Organization.Type);

const envPrefixOf = (appName: string): string => `${pipe(appName, Str.replaceAll("-", "_"))}_`;

const prefixOf = (resource: unknown, appName: string): Option.Option<string> =>
  Match.value(resource).pipe(
    Match.when(namedByAccount, () => Option.none<string>()),
    Match.when(Rules.isList, () => Option.some(envPrefixOf(appName))),
    Match.orElse(() => Option.some(`${appName}-`)),
  );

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

import { Organization } from "@alchemy.run/cloudflare/Access";
import { Record as DnsRecord } from "@alchemy.run/cloudflare/DNS";
import { isList } from "@alchemy.run/cloudflare/Rules";
import { Zone } from "@alchemy.run/cloudflare/Zone";
import { isResourceOfType } from "alchemy/Resource";
import { Stack } from "alchemy/Stack";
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

/** @hime5 workers-otel.app-name.cloudflare-namespace */
const CLOUDFLARE_NAMESPACE = "Cloudflare";

/** @hime5 workers-otel.app-name.type-separator */
const TYPE_SEPARATOR = ".";

const decodeNamed = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }));

const namedOutside = (resource: unknown): boolean =>
  isResourceOfType(resource, Zone.Type) ||
  isResourceOfType(resource, Organization.Type) ||
  isResourceOfType(resource, DnsRecord.Type);

const inCloudflare = (type: string): boolean =>
  Arr.contains(Str.split(TYPE_SEPARATOR)(type), CLOUDFLARE_NAMESPACE);

const envPrefixOf = (appName: string): string => `${pipe(appName, Str.replaceAll("-", "_"))}_`;

const prefixOf = (resource: unknown, appName: string): Option.Option<string> =>
  Match.value(resource).pipe(
    Match.when(namedOutside, () => Option.none<string>()),
    Match.when(isList, () => Option.some(envPrefixOf(appName))),
    Match.orElse(() => Option.some(`${appName}-`)),
  );

const cloudflarePrefixOf = (
  resource: Readonly<{ Type: string }>,
  appName: string,
): Option.Option<string> =>
  pipe(
    prefixOf(resource, appName),
    Option.filter(() => inCloudflare(resource.Type)),
  );

const describeUnprefixed = (
  resource: Readonly<{ FQN: string; Type: string; Props: unknown }>,
  appName: string,
): readonly string[] =>
  pipe(
    Option.all({
      prefix: cloudflarePrefixOf(resource, appName),
      named: decodeNamed(resource.Props),
    }),
    Option.filter(({ prefix, named }) => !Str.startsWith(prefix)(named.name)),
    Option.map(({ named }) => `${resource.FQN}: ${named.name}`),
    Option.toArray,
  );

export const appNamed = (appName: string): AppNamed => {
  const prefix = `${appName}-`;
  const requireAppPrefix = Effect.gen(function* requireAppPrefix() {
    const { name, resources } = yield* Stack;
    const offenders = [
      ...Arr.filter([`Stack: ${name}`], () => name !== appName && !Str.startsWith(prefix)(name)),
      ...pipe(
        Rec.values(resources),
        Arr.flatMap((resource) => describeUnprefixed(resource, appName)),
      ),
    ];
    if (Arr.isReadonlyArrayNonEmpty(offenders)) {
      return yield* Effect.die(
        new Error(
          `Alchemy のスタック名は "${appName}" か "${prefix}" で始まる名前、Cloudflare のリソース名は "${prefix}"（Rules.List は "${envPrefixOf(appName)}"、Zone と DNS レコードはドメイン、Access.Organization はチーム名そのもの）で始める: ${Arr.join(offenders, ", ")}`,
        ),
      );
    }
    return offenders;
  });
  return { prefix, requireAppPrefix };
};

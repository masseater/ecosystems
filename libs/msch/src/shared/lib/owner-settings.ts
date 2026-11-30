import { Effect, Option, Schema, String as Str, pipe } from "effect";
import { resolveConfigFromFile } from "vite-plus";

import marketplace from "#/shared/config/masseater-marketplace.json" with { type: "json" };

import { RepositoryFiles } from "./repository-files.ts";
import { startedOnce } from "./started-once.ts";

const CONFIG_FILE = "vite.config.ts";
const TRAILING_SLASH = /\/*$/u;
const SCOPE_SEPARATOR = "/";

export const PUBLIC_REGISTRY = "https://registry.npmjs.org/";

const Marketplace = Schema.Struct({
  name: Schema.String,
  repository: Schema.String,
  plugins: Schema.Array(Schema.String),
});
const SkillSource = Schema.Struct({ repository: Schema.String, root: Schema.String });
const Broker = Schema.Struct({ url: Schema.String, audience: Schema.String });

const Configured = Schema.Struct({
  msch: Schema.Struct({
    packages: Schema.optional(
      Schema.Struct({
        scope: Schema.optional(Schema.String),
        registry: Schema.optional(Schema.String),
      }),
    ),
    installs: Schema.optional(Schema.Struct({ registry: Schema.optional(Schema.String) })),
    agents: Schema.optional(
      Schema.Struct({
        marketplace: Schema.optional(Marketplace),
        skills: Schema.optional(Schema.Union([SkillSource, Schema.Literal("marketplace")])),
      }),
    ),
    broker: Schema.optional(Schema.Union([Broker, Schema.Literal(false)])),
  }),
});
const decodeConfigured = Schema.decodeUnknownOption(Configured);

type ConfiguredSettings = (typeof Configured.Type)["msch"];

export type AgentMarketplace = typeof Marketplace.Type;
export type SkillSource = typeof SkillSource.Type;
export type CredentialBroker = typeof Broker.Type;

export interface OwnerSettings {
  readonly scope: string;
  readonly publishRegistry: string;
  readonly installRegistry: string;
  readonly marketplace: AgentMarketplace;
  readonly skills: SkillSource | "marketplace";
  readonly broker: Option.Option<CredentialBroker>;
}

export const withTrailingSlash = (url: string): string =>
  `${Str.replace(TRAILING_SLASH, "")(url)}/`;

const scopeOf = (scope: string): string =>
  `${Str.replace(TRAILING_SLASH, "")(scope)}${SCOPE_SEPARATOR}`;

export const DEFAULT_SETTINGS: OwnerSettings = {
  scope: "@r_masseater/",
  publishRegistry: PUBLIC_REGISTRY,
  installRegistry: "https://npm.flatt.tech/",
  marketplace: {
    name: marketplace.name,
    repository: "masseater/masseater.dev",
    plugins: marketplace.plugins.map(({ name }) => name),
  },
  skills: { repository: "masseater/skills", root: "plugins/masseater-skills/skills" },
  broker: Option.some({
    url: "https://credentials.masseater.dev/",
    audience: "masseater-dev-credential-broker",
  }),
};

const brokerOf = (configured: ConfiguredSettings["broker"]): Option.Option<CredentialBroker> => {
  if (configured === false) {
    return Option.none();
  }
  return pipe(
    Option.fromUndefinedOr(configured),
    Option.map(({ url, audience }) => ({ url: withTrailingSlash(url), audience })),
    Option.orElse(() => DEFAULT_SETTINGS.broker),
  );
};

const packagesOf = ({
  scope,
  registry,
}: NonNullable<ConfiguredSettings["packages"]>): Pick<
  OwnerSettings,
  "scope" | "publishRegistry"
> => ({
  scope: Option.match(Option.fromUndefinedOr(scope), {
    onNone: () => DEFAULT_SETTINGS.scope,
    onSome: scopeOf,
  }),
  publishRegistry: withTrailingSlash(registry ?? DEFAULT_SETTINGS.publishRegistry),
});

const installsOf = ({
  registry,
}: NonNullable<ConfiguredSettings["installs"]>): Pick<OwnerSettings, "installRegistry"> => ({
  installRegistry: withTrailingSlash(registry ?? DEFAULT_SETTINGS.installRegistry),
});

const agentsOf = ({
  marketplace: configured,
  skills,
}: NonNullable<ConfiguredSettings["agents"]>): Pick<OwnerSettings, "marketplace" | "skills"> => ({
  marketplace: configured ?? DEFAULT_SETTINGS.marketplace,
  skills: skills ?? DEFAULT_SETTINGS.skills,
});

export const settingsOf = (config: unknown): OwnerSettings =>
  pipe(
    decodeConfigured(config),
    Option.map(
      ({ msch: { packages = {}, installs = {}, agents = {}, broker } }): OwnerSettings => ({
        ...packagesOf(packages),
        ...installsOf(installs),
        ...agentsOf(agents),
        broker: brokerOf(broker),
      }),
    ),
    Option.getOrElse(() => DEFAULT_SETTINGS),
  );

const resolvedOnce = startedOnce<unknown>();

const taggedError = Schema.TaggedError;

class OwnerConfigUnreadable extends taggedError<
  OwnerConfigUnreadable,
  { readonly brand: unique symbol }
>()("OwnerConfigUnreadable", { file: Schema.String }) {}

export const ownerSettings = Effect.fn("ownerSettings")(function* ownerSettings(root: string) {
  const files = yield* RepositoryFiles;
  const file = files.join(root, CONFIG_FILE);
  const exists = yield* files.exists(file);
  if (!exists) {
    return DEFAULT_SETTINGS;
  }
  const config = yield* Effect.tryPromise({
    try: () => resolvedOnce(file, () => resolveConfigFromFile(file)),
    catch: () => OwnerConfigUnreadable.make({ file }),
  }).pipe(Effect.option);
  return pipe(
    config,
    Option.map(settingsOf),
    Option.getOrElse(() => DEFAULT_SETTINGS),
  );
});

export const isPublicRegistry = (registry: string): boolean =>
  withTrailingSlash(registry) === PUBLIC_REGISTRY;

export const scopeOfName = (name: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(name, Str.startsWith("@")),
    Option.flatMap((scoped) =>
      pipe(
        Str.indexOf(SCOPE_SEPARATOR)(scoped),
        Option.map((end) => scoped.slice(0, end + SCOPE_SEPARATOR.length)),
      ),
    ),
  );

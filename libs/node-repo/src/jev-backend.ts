import {
  Array as Arr,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

/** Where a hook runs: in CI, in a cloud session or on a local machine. */
export type Place = "ci" | "cloud" | "local";

/** Where a model request comes from, attributed to the place, project, hook and session. */
export interface Origin {
  readonly place: Place;
  readonly project: string;
  readonly hook: string;
  readonly sessionId: string;
}

/** Settings of the model the plugin hooks call through OpenRouter. */
export interface JevSettings {
  readonly openRouterKey: string;
  readonly openRouterModel: string;
  readonly allowTraining: boolean;
  readonly attribution: Readonly<Record<string, string>>;
}

/** How to call the model the hooks use: endpoint, key, model, extra fields and headers. */
export interface JevBackend {
  readonly apiKey: string;
  readonly baseURL: string;
  readonly model: string;
  readonly extra: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly textState: boolean;
}

/** Environment values that tell where a hook runs. */
export interface PlaceEnv {
  readonly githubActions: string;
  readonly remote: string;
}

/** Named pieces of context a hook hands to the model. */
export type JevState = Readonly<Record<string, string>>;

/**
 * Model the hooks call when no model is configured.
 * @hime5 node-repo.jev-backend.default-model
 */
const DEFAULT_OPENROUTER_MODEL = "respan/span-01-lite";

/**
 * Prefix of models that take their context as text rather than as an object.
 * @hime5 node-repo.jev-backend.text-state-prefix
 */
const TEXT_STATE_PREFIX = "respan/";

/** Writes a value as JSON text. */
const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

/** Tells where a hook runs from its environment. */
export const placeOf = (env: PlaceEnv): Place => {
  if (env.githubActions === "true") {
    return "ci";
  }
  if (env.remote === "true") {
    return "cloud";
  }
  return "local";
};

/** Turns the training permission into the OpenRouter data collection setting. */
const dataCollection = (allowTraining: boolean): string => {
  if (allowTraining) {
    return "allow";
  }
  return "deny";
};

/** Builds the request settings for the hooks' model, attributed to where the call comes from. */
export const jevBackend = (settings: JevSettings, origin: Origin): JevBackend => {
  const model = pipe(
    Option.liftPredicate(settings.openRouterModel, Str.isNonEmpty),
    Option.getOrElse(() => DEFAULT_OPENROUTER_MODEL),
  );
  const session = pipe(
    Option.liftPredicate(origin.sessionId, Str.isNonEmpty),
    Option.match({ onNone: () => ({}), onSome: (id) => ({ session_id: id }) }),
  );
  return {
    apiKey: settings.openRouterKey,
    baseURL: "https://openrouter.ai/api",
    model,
    extra: {
      provider: { data_collection: dataCollection(settings.allowTraining) },
      user: `${origin.place}:${origin.project}:${origin.hook}`,
      ...session,
    },
    headers: settings.attribution,
    textState: Str.startsWith(TEXT_STATE_PREFIX)(model),
  };
};

/** Writes one piece of context as a Markdown section. */
const sectionOf = ([key, value]: readonly [string, unknown]): string => {
  const text = pipe(
    Option.liftPredicate(value, Predicate.isString),
    Option.orElse(() => encodeJson(value)),
    Option.getOrElse(() => ""),
  );
  return `## ${key}\n${text}`;
};

/** Hands context to the model in the form it accepts: as an object or as Markdown sections. */
export const stateFor = (backend: JevBackend, state: JevState): JevState | string => {
  if (!backend.textState) {
    return state;
  }
  return pipe(Rec.toEntries(state), Arr.map(sectionOf), Arr.join("\n\n"));
};

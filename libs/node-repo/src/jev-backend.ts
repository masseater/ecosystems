import {
  Array as Arr,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

/** @hime5 node-repo.jev-backend.place */
export type Place = "ci" | "cloud" | "local";

/** @hime5 node-repo.jev-backend.origin */
export interface Origin {
  readonly place: Place;
  readonly project: string;
  readonly hook: string;
  readonly sessionId: string;
}

/** @hime5 node-repo.jev-backend.jev-settings */
export interface JevSettings {
  readonly openRouterKey: string;
  readonly openRouterModel: string;
  readonly allowTraining: boolean;
  readonly attribution: Readonly<Record<string, string>>;
}

/** @hime5 node-repo.jev-backend.jev-backend */
export interface JevBackend {
  readonly apiKey: string;
  readonly baseURL: string;
  readonly model: string;
  readonly extra: Readonly<Record<string, unknown>>;
  readonly headers: Readonly<Record<string, string>>;
  readonly textState: boolean;
}

/** @hime5 node-repo.jev-backend.place-env */
export interface PlaceEnv {
  readonly githubActions: string;
  readonly remote: string;
}

/** @hime5 node-repo.jev-backend.jev-state */
export type JevState = Readonly<Record<string, string>>;

/** @hime5 node-repo.jev-backend.default-model */
const DEFAULT_OPENROUTER_MODEL = "respan/span-01-lite";

/** @hime5 node-repo.jev-backend.text-state-prefix */
const TEXT_STATE_PREFIX = "respan/";

const encodeJson = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

export const placeOf = (env: PlaceEnv): Place => {
  if (env.githubActions === "true") {
    return "ci";
  }
  if (env.remote === "true") {
    return "cloud";
  }
  return "local";
};

const dataCollection = (allowTraining: boolean): string => {
  if (allowTraining) {
    return "allow";
  }
  return "deny";
};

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

const sectionOf = ([key, value]: readonly [string, unknown]): string => {
  const text = pipe(
    Option.liftPredicate(value, Predicate.isString),
    Option.orElse(() => encodeJson(value)),
    Option.getOrElse(() => ""),
  );
  return `## ${key}\n${text}`;
};

export const stateFor = (backend: JevBackend, state: JevState): JevState | string => {
  if (!backend.textState) {
    return state;
  }
  return pipe(Rec.toEntries(state), Arr.map(sectionOf), Arr.join("\n\n"));
};

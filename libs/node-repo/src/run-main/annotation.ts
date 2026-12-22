import { Array as Arr, Config, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 node-repo.run-main.annotation.properties */
type Properties = Readonly<Record<string, string | number | undefined>>;

/** @hime5 node-repo.run-main.annotation.in-actions */
export const inActions: Effect.Effect<boolean> = Config.Boolean("GITHUB_ACTIONS").pipe(
  Effect.orElseSucceed(() => false),
);

const escapedMessage = (text: string): string =>
  pipe(text, Str.replaceAll("%", "%25"), Str.replaceAll("\r", "%0D"), Str.replaceAll("\n", "%0A"));

const escapedProperty = (text: string): string =>
  pipe(escapedMessage(text), Str.replaceAll(":", "%3A"), Str.replaceAll(",", "%2C"));

const propertiesOf = (properties: Properties): string =>
  pipe(
    Rec.toEntries(properties),
    Arr.flatMap(([name, value]) =>
      pipe(
        Option.fromUndefinedOr(value),
        Option.map((given) => `${name}=${escapedProperty(String(given))}`),
        Option.toArray,
      ),
    ),
    Arr.join(","),
  );

/** @internal */
export const errorAnnotation = (message: string, properties: Properties = {}): string =>
  pipe(
    ["::error", propertiesOf(properties)],
    Arr.filter(Str.isNonEmpty),
    Arr.join(" "),
    (head) => `${head}::${escapedMessage(message)}`,
  );

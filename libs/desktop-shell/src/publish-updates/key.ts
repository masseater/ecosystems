import { run } from "@r_masseater/node-repo/process";
import {
  Array as Arr,
  Config,
  Effect,
  FileSystem,
  Option,
  Path,
  String as Str,
  pipe,
} from "effect";

import { environmentOf, manifest } from "#/publish-updates/manifest.ts";

/** @hime5 desktop-shell.key.signing-secret */
const SECRET = "TAURI_SIGNING_PRIVATE_KEY";

/** @hime5 desktop-shell.key.private-key-file */
const KEY = "updater.key";

/** @hime5 desktop-shell.key.public-extension */
const PUBLIC = ".pub";

/** @hime5 desktop-shell.key.secrets-file */
const SECRETS_FILE = "secrets.env";

/** @hime5 desktop-shell.key.missing-status */
const MISSING = "HTTP 404";

const hasKey = Effect.fn(function* hasKey(environment: string) {
  const present = yield* run("gh", [
    "api",
    "--paginate",
    `${environment}/secrets`,
    "--jq",
    ".secrets[].name",
  ]);
  return pipe(present, Str.split("\n"), Arr.contains(SECRET));
});

/** @hime5 desktop-shell.key.generate */
const generate = Effect.gen(function* generate() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const key = path.join(directory, KEY);
  yield* run("tauri", ["signer", "generate", "--ci", "-w", key]);
  const privateKey = yield* fileSystem.readFileString(key);
  const publicKey = yield* fileSystem.readFileString(`${key}${PUBLIC}`);
  return { privateKey, publicKey: Str.trim(publicKey) };
});

const store = Effect.fn(function* store(repository: string, environment: string) {
  const { privateKey, publicKey } = yield* generate;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const secrets = path.join(directory, SECRETS_FILE);
  yield* fileSystem.writeFileString(secrets, `${SECRET}="${Str.trim(privateKey)}"\n`);
  yield* run("gh", [
    "secret",
    "set",
    "--env-file",
    secrets,
    "--env",
    environment,
    "--repo",
    repository,
  ]);
  return publicKey;
});

const report = Effect.fn(function* report(name: string, publicKey: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* Effect.log(`${name} updater public key: ${publicKey}`);
  const summary = yield* Config.String("GITHUB_STEP_SUMMARY");
  yield* fileSystem.writeFileString(summary, `${name}: \`${publicKey}\`\n`, { flag: "a" });
});

const ensureEnvironment = (api: string): ReturnType<typeof run> =>
  run("gh", ["api", api]).pipe(
    Effect.catchIf(
      ({ message }) => Str.includes(MISSING)(message),
      () => run("gh", ["api", "-X", "PUT", api]),
    ),
  );

const ensureKey = Effect.fn(function* ensureKey(name: string) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const environment = environmentOf(name);
  const api = `repos/${repository}/environments/${environment}`;
  yield* ensureEnvironment(api);
  if (yield* hasKey(api)) {
    return Option.none();
  }
  const publicKey = yield* store(repository, environment);
  return Option.some(publicKey);
});

/**
 * @hime5 desktop-shell.key.updater-key
 * @internal
 */
export const updaterKey = Effect.gen(function* updaterKey() {
  const { name } = yield* manifest;
  const created = yield* ensureKey(name);
  return yield* Option.match(created, {
    onNone: () =>
      Effect.log(`${environmentOf(name)} already has ${SECRET}; installed apps trust it`),
    onSome: (publicKey) => report(name, publicKey),
  });
}).pipe(Effect.scoped);

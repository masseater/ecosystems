import { mustSucceed, outputOf } from "@r_masseater/node-repo/process";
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

/**
 * Environment secret holding the private key Tauri signs updater bundles with.
 * @hime5 desktop-shell.key.signing-secret
 */
const SECRET = "TAURI_SIGNING_PRIVATE_KEY";

/**
 * File the Tauri signer writes the new private key to in a temporary folder.
 * @hime5 desktop-shell.key.private-key-file
 */
const KEY = "updater.key";

/**
 * Extension the Tauri signer adds for the public half of a generated key.
 * @hime5 desktop-shell.key.public-extension
 */
const PUBLIC = ".pub";

/**
 * Temporary env file that passes the private key to the GitHub CLI without putting it on the
 * command line.
 * @hime5 desktop-shell.key.secrets-file
 */
const SECRETS_FILE = "secrets.env";

/** Tells whether a deployment environment already holds the updater signing secret. */
const hasKey = Effect.fn("updaterKey.hasKey")(function* hasKey(environment: string) {
  const present = yield* outputOf({
    command: "gh",
    args: ["api", `${environment}/secrets`, "--jq", ".secrets[].name"],
  });
  return pipe(present, Str.split("\n"), Arr.contains(SECRET));
});

/**
 * Creates a new updater key pair with the Tauri signer and reads both halves back.
 * @hime5 desktop-shell.key.generate
 */
const generate = Effect.gen(function* generate() {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const key = path.join(directory, KEY);
  yield* mustSucceed({ command: "tauri", args: ["signer", "generate", "--ci", "-w", key] });
  const privateKey = yield* fileSystem.readFileString(key);
  const publicKey = yield* fileSystem.readFileString(`${key}${PUBLIC}`);
  return { privateKey, publicKey: Str.trim(publicKey) };
});

/**
 * Generates a key pair, saves its private half as an environment secret and returns the public
 * half.
 */
const store = Effect.fn("updaterKey.store")(function* store(
  repository: string,
  environment: string,
) {
  const { privateKey, publicKey } = yield* generate;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fileSystem.makeTempDirectoryScoped();
  const secrets = path.join(directory, SECRETS_FILE);
  yield* fileSystem.writeFileString(secrets, `${SECRET}="${Str.trim(privateKey)}"\n`);
  yield* outputOf({
    command: "gh",
    args: ["secret", "set", "--env-file", secrets, "--env", environment, "--repo", repository],
  });
  return publicKey;
});

/**
 * Logs a newly created updater public key and adds it to the job summary so it can go into the app
 * config.
 */
const report = Effect.fn("updaterKey.report")(function* report(name: string, publicKey: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  yield* Effect.log(`${name} updater public key: ${publicKey}`);
  const summary = yield* Config.String("GITHUB_STEP_SUMMARY");
  yield* fileSystem.writeFileString(summary, `${name}: \`${publicKey}\`\n`, { flag: "a" });
});

/**
 * Makes sure the app's release environment exists and holds a signing key, returning the public key
 * only when one was just created.
 */
const ensureKey = Effect.fn("updaterKey.ensureKey")(function* ensureKey(name: string) {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const environment = environmentOf(name);
  const api = `repos/${repository}/environments/${environment}`;
  yield* outputOf({ command: "gh", args: ["api", "-X", "PUT", api] });
  if (yield* hasKey(api)) {
    return Option.none();
  }
  const publicKey = yield* store(repository, environment);
  return Option.some(publicKey);
});

/**
 * Release step that gives an app an updater signing key once and never replaces it, since installed
 * apps trust the existing one.
 * @internal
 * @hime5 desktop-shell.key.updater-key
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

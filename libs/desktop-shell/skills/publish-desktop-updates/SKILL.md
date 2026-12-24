---
name: publish-desktop-updates
description: Use when a Tauri desktop app built on @r_masseater/desktop-shell must ship signed installers that installed copies update themselves from - adding the release tasks to vite.config.ts, creating the updater signing key once, pointing the app's updater at the feed, and collecting Tauri bundles for a GitHub Release. Also use when the release job fails to find or copy a bundle, when the feed has no installer, or when installed apps never see a new version. Wiring the app itself is a separate task.
---

# publish-desktop-updates

## 前提

- <skill:@r_masseater/desktop-shell#set-up-desktop-app>
- [Release CLI](../../src/desktop-release-command.ts)
- [Updater feed](../../src/publish-updates/feed.ts)
- [Updater key](../../src/publish-updates/key.ts)
- [Release names](../../src/publish-updates/manifest.ts)
- [Release tasks](../../src/desktop-tauri-vite.ts)
- [Update prompt](../../native/desktop-shell/src/update_app/mod.rs)

A release of a desktop app runs in GitHub Actions through `msch publish`, which builds each `release:<os>` task of the app, uploads `release-assets/` to the GitHub Release `<name>-v<version>`, and then runs the app's `release:publish` task. The release commands of this package fill those tasks: `bundle-collect` copies signed bundles into `release-assets/`, `updater-feed` writes `latest.json` to a separate release named `<name>-updater`, and `updater-key` makes the signing key. `<name>` is the `name` of the app's `package.json` throughout.

## Setup

Add the release tasks next to the app tasks:

```ts
import { tauriAppConfig, tauriAppTasks, tauriReleaseTasks } from "@r_masseater/desktop-shell/vite";
import { Option } from "effect";
import { defineConfig } from "vite-plus";

export default defineConfig({
  ...tauriAppConfig({ devPort: 1420, viewport: Option.none() }),
  run: { tasks: { ...tauriAppTasks(), ...tauriReleaseTasks() } },
});
```

`tauriReleaseTasks()` adds three uncached tasks:

| Task              | Command                                                                                             | Runs                                           |
| ----------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `release:windows` | `tauri build --config src-tauri/tauri.release.conf.json --bundles nsis`, then `bundle-collect nsis` | on the Windows runner of the publish workflow  |
| `release:publish` | `updater-feed`                                                                                      | after the GitHub Release of the version exists |
| `updater-key`     | `updater-key`                                                                                       | once per app, in a workflow                    |

The release commands run as `node <package>/release-cli` from the app's directory and read its `package.json`. They need `@r_masseater/node-repo` with its peer packages, the `gh` CLI, and for `tauri build` and `tauri signer` the `@tauri-apps/cli` package.

## Core Patterns

### Keep the package name a plain name

The commands put `<name>` into file names, a release tag and a GitHub environment name, and `msch publish` uses the unscoped name for the same environment. Use a name such as `sketchbook`, not `@me/sketchbook`. With a scoped name, `bundle-collect` fails with `NotFound: FileSystem.copyFile` because the copy target `release-assets/nsis/@me/sketchbook_…` lies in a folder that does not exist, and `updater-key` writes the key to an environment that the build job does not read.

### Create the signing key once

Run `vp run updater-key` from the app's directory in a GitHub Actions job with `GH_TOKEN` allowed to manage environments and their secrets. It:

1. creates the environment `<name>-release` if it is missing;
2. when that environment has no `TAURI_SIGNING_PRIVATE_KEY`, generates a key pair with `tauri signer generate --ci`, stores the private key as that secret, and prints the public key to the log and to the job summary;
3. when the secret is already there, changes nothing, so installed apps keep trusting the key.

It needs `GITHUB_REPOSITORY` and `GITHUB_STEP_SUMMARY`, which Actions sets. The publish workflow's build job runs in that environment and passes the secret to `tauri build`, which signs each updater bundle.

### Point the updater at the feed

Put the printed public key and the feed URL in the base `src-tauri/tauri.conf.json`, because the shell registers the updater plugin in every build:

```json
{
  "plugins": {
    "updater": {
      "pubkey": "<public key printed by updater-key>",
      "endpoints": [
        "https://github.com/octo/sketchbook/releases/download/sketchbook-updater/latest.json"
      ]
    }
  }
}
```

The feed lives in the release tagged `<name>-updater` of `GITHUB_REPOSITORY`, which `updater-feed` creates with `--latest=false` and overwrites on each release. The common Tauri URL `releases/latest/download/latest.json` never reaches it.

Then make the release build produce updater bundles and their signatures in `src-tauri/tauri.release.conf.json`, which `release:windows` merges over the base config:

```json
{
  "bundle": { "createUpdaterArtifacts": true }
}
```

### Collect the bundles where the release commands look

`bundle-collect <kind>…` reads `<git root>/target/release/bundle/<kind>/`, copies every file of the `version` in `package.json` that ends in the kind's extension or that extension plus `.sig`, and renames the part before the version to `<name>`: `Sketchbook_0.1.0_x64-setup.exe` becomes `release-assets/nsis/sketchbook_0.1.0_x64-setup.exe`. Bundles of other versions that an earlier build left there stay behind, and the command fails when there is none of this version. The kinds are `nsis` (`.exe`), `msi`, `deb`, `rpm`, `appimage` and `dmg`.

- Take the app's version from `package.json` in `tauri.conf.json` (`"version": "../package.json"`). An installed app compares its own version with the feed, so a build whose version differs from `package.json` would offer the same update at every start; `bundle-collect` refuses it.
- Build into the root `target/`: make `src-tauri` a member of a Cargo workspace at the repository root, or set `CARGO_TARGET_DIR` to `<git root>/target`. A Tauri crate with its own `src-tauri/target/` leaves the root folder empty and the command fails reading it.
- Add another platform with a task of your own that builds and then collects, with `bundleCollect` from `@r_masseater/desktop-shell/vite`:

```ts
import { bundleCollect } from "@r_masseater/desktop-shell/vite";

const releaseLinux = {
  command: `tauri build --config src-tauri/tauri.release.conf.json --bundles appimage && ${bundleCollect(["appimage"])}`,
  cache: false,
};
```

Add it as `"release:linux": releaseLinux` in `run.tasks`; `msch publish` builds each `release:<os>` task on a runner of that system.

### Know what the feed contains

`updater-feed` runs with `GITHUB_REPOSITORY`, `GITHUB_SHA` and `RELEASE_TAG` set by the publish workflow. It lists every `.sig` in `release-assets/`, and turns each signed file into a platform entry by its ending:

| File ending             | Feed platform                        |
| ----------------------- | ------------------------------------ |
| `_x64-setup.exe`        | `windows-x86_64`                     |
| `_x86-setup.exe`        | `windows-i686`                       |
| `_arm64-setup.exe`      | `windows-aarch64`                    |
| `_aarch64.app.tar.gz`   | `darwin-aarch64`                     |
| `_x64.app.tar.gz`       | `darwin-x86_64`                      |
| `_universal.app.tar.gz` | `darwin-aarch64` and `darwin-x86_64` |
| `_amd64.AppImage`       | `linux-x86_64`                       |
| `_i386.AppImage`        | `linux-i686`                         |
| `_aarch64.AppImage`     | `linux-aarch64`                      |
| `_armhf.AppImage`       | `linux-armv7`                        |

Each entry downloads from `https://github.com/<repo>/releases/download/<RELEASE_TAG>/<file>`. Signed files with other endings are left out with a warning, and the command stops with `release-assets has no signed installer` when none matches. When the feed already offers a newer version, such as after a re-run of an older publish, the command leaves it as it is.

## Common Mistakes

### Making a new key for an app that is already installed

Deleting `TAURI_SIGNING_PRIVATE_KEY` from `<name>-release` and running `updater-key` again creates a key that installed copies do not trust: they reject every later update and must be reinstalled by hand. Keep the secret; `updater-key` refuses to replace it on purpose ([key](../../src/publish-updates/key.ts)).

### HIGH: the updater endpoint on the repository's latest release

Wrong: `https://github.com/octo/sketchbook/releases/latest/download/latest.json`. The feed is uploaded only to the `sketchbook-updater` release, so installed apps find no update. Use `releases/download/<name>-updater/latest.json` ([feed](../../src/publish-updates/feed.ts), [names](../../src/publish-updates/manifest.ts)).

### HIGH: no updater artifacts in the release build

Without `bundle.createUpdaterArtifacts` Tauri writes no `.sig` files, so `bundle-collect` copies only installers and `updater-feed` stops with `release-assets has no signed installer`. Set it in `tauri.release.conf.json` ([release CLI](../../src/desktop-release-command.ts)).

### HIGH: a scoped package name

Wrong: `"name": "@me/sketchbook"`. `bundle-collect` fails copying, and the key and the build use different environments. Use a plain name ([release CLI](../../src/desktop-release-command.ts)).

### MEDIUM: collecting a build of another version

`bundle-collect` dies with `… has no .exe of version 0.2.0 (found: …)` when `tauri.conf.json` has a version of its own or the build did not run after the version was raised. Let `version` name the `package.json` of the app, and build again ([release CLI](../../src/desktop-release-command.ts)).

### MEDIUM: collecting a kind that ships a folder

`bundle-collect app` dies with `app is not a Tauri bundle kind that ships one file`: the command copies single files only. The macOS updater bundle `.app.tar.gz` has to be copied to `release-assets/` by your own task ([release CLI](../../src/desktop-release-command.ts)).

## Completion

- `vp run release:windows` on Windows leaves `release-assets/nsis/<name>_<version>_x64-setup.exe` and its `.sig`.
- After a publish run, the release `<name>-updater` holds `latest.json` with a `windows-x86_64` entry whose `url` points at the version's release and whose `signature` is the `.sig` content.
- An installed older version shows the update dialog at its next start. If not, open the endpoint URL from `tauri.conf.json` in a browser; it must download that `latest.json`.

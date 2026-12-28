# @r_masseater/desktop-shell

What Tauri desktop apps share: screen telemetry, Vite settings, the release commands, the media-notes screen parts built with Effect UI, and the Rust crates `desktop-shell` and `media-notes`.

```sh
vp add @r_masseater/desktop-shell @r_masseater/node-repo @r_masseater/quinvaro effect @effect/platform-node-shared @effect/sql-sqlite-node string-width
```

The release commands run through `tauriReleaseTasks` and `bundleCollect` of `@r_masseater/desktop-shell/vite`: `bundle-collect <kind>` copies a Tauri bundle and its signature into `release-assets/`, `updater-feed` writes the updater feed of a released version to the `<name>-updater` GitHub Release, and `updater-key` makes the updater signing key in the `<name>-release` environment and prints the public key. The Rust crates are in `native/` and ship in this package, so an app depends on them with a path dependency into its `node_modules`.

## Core Concepts

- **Shared shell**: the parts common to every Tauri app, which each app imports instead of copying.
- **Release command**: a task that collects a bundle, writes the updater feed or makes the signing key.
- **Shipped crate**: the Rust code is inside the npm package, and an app depends on it by path.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/desktop-shell": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)

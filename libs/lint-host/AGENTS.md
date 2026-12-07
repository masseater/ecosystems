# @masseater.dev/lint-host

This workspace holds the parts that run linters written in Rust (y8 and wism) from Node.js: building and loading the napi addon, the CLI that reads the vite.config.ts settings and the files git tracks, parsing rule settings, and passing traces along.

- Do not put anything that differs per linter here (rules, diagnostic shapes, settings contents). Keep it in each linter.
- `native` builds the addon in the dev profile for this repository's own checks and tests. Only `native:release` builds what is published, into `native/release/`.
- `loadAddon` loads the package's own `native/` build before the platform package, because the bin shims of pnpm put `node_modules/.pnpm/node_modules` on `NODE_PATH`, where an older published platform package of the same linter can be found.

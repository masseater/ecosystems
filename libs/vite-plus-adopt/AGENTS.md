# @r_masseater/vite-plus-adopt

This workspace carries `dependencyRules` as a vpa tool. Every other tool that it used to run is a package of its own in [masseater/vpa](github:masseater/vpa) or in the repository of the linter. It stays here until the generic linter base of masseater/masseater.dev#2551 can express these rules, so do not add another check to it.

`renovate.json` is a Renovate preset that other repositories still extend by its path. Keep it where it is.

- `fallow` loads `fallow-type-aware` only at the same version, and the companion is published about 46 minutes before `fallow`, so the preset groups both as `fallow` with `minimumGroupSize: 2`. Give any other pair of packages that must move together the same rule in this preset, never in a repository's own Renovate config.
- Group in the shared Renovate preset the versions that must move together: each `@effect/tsgo` with the `oxlint-tsgolint` it pins (oxlint stays at the exact version vite-plus pins), vitest packages with vite-plus, and the better-auth family (`better-auth`, `@better-auth/**`, `auth`). `upstream.effect` of tsrs-effect must equal the catalog `@effect/tsgo`.

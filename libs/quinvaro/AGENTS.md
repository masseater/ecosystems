# @r_masseater/quinvaro

This workspace holds the functions that more than one package in masseater's repositories needs on Node.js, Cloudflare Workers and browsers alike. masseater.dev and skills use it from npm.

- Use only `effect`, `@r_masseater/glossary` and the web platform APIs that all three runtimes have, such as `fetch`, `Request`, `Response`, Web Crypto and Web Streams. Do not import Node.js modules, touch a file system or start a process.
- Do not expose types of `effect/http` or other unstable `effect` modules in a signature. Describe what a function reads with an interface of its own, as `okOr` does with `Answered`.
- Functions that need Node.js belong in the package of their domain, such as `@r_masseater/node-repo` or `@r_masseater/kestrion`.
- Each subpath has a skill in `skills/` that lists its functions. Update the skill when a function is added, renamed or removed.

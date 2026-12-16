# @r_masseater/quinvaro

This workspace holds the functions that more than one package in masseater's repositories needs on Node.js, Cloudflare Workers and browsers alike. masseater.dev and skills use it from npm.

- Each subpath reads strings or values only. Do not touch a file system, a process or a network here, and do not depend on Node.js modules.
- Functions that only Node.js callers use belong in `@r_masseater/node-repo`.

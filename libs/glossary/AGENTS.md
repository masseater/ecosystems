# @r_masseater/glossary

This workspace holds the string values whose meaning is the same wherever they appear, such as the Markdown extension `.md`, the Git ref `HEAD` or the file name `package.json`. Every masseater package that writes one of them imports it from here, and hime5 reports the same value written as a literal.

- Hold only literals: no functions, no imports and no dependencies, so that code on Node.js, Cloudflare Workers and browsers can depend on it.
- Name each value by what the value itself is, such as `MARKDOWN_EXTENSION`, never by what a caller uses it for.
- Leave out values whose meaning depends on the spec that reads them, such as `"default"`, `"main"` or `.git`.

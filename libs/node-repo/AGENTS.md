# @r_masseater/node-repo

This workspace takes over what every Node.js command of masseater needs around its own work, so that the command itself holds only that work.

- An entry hides a decision that its users should not have to make, such as where a file lies or which exit code a failure gets. Do not add an entry or an export that only makes a helper reachable, and do not add something here because several repositories happen to need it. A different job belongs in a package of its own.
- Do not add a `bin`: msch treats an `@r_masseater` package with a `bin` as one it applies and refuses every direct use of it.
- `usage` counts which exports callers really call. Without `USAGE_METER_SPOOL` it returns every value unchanged, so it must stay free to import: load SQLite only when the counts are written.

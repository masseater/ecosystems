Make the rules exported by the `my-rules` package (version 1.2.0) record how often callers use them, so that runs with `USAGE_METER_SPOOL` set report each rule.

## Fixture

`my-rules/package.json` in a temporary directory. The check imports the rules, calls `no-foo` once and exits.

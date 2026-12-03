# @r_masseater/mdlct

This workspace checks agent skills against the mdlct dialect.

- The fixtures in `fixtures/` are the specification. Change the dialect by adding or changing a fixture and its `expected.json` first, then the code. Do not describe the dialect anywhere else in prose beyond the summary in the README.
- `mdlct check` is deterministic: it never guesses, and it has no exceptions, suppressions or allow lists. Fix a false positive by narrowing what the rule matches.
- The package is a command line tool with no programmatic API. Do not export functions from the package.

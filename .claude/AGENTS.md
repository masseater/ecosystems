# claude-harness

This workspace holds the Claude Code settings and hooks for this repository.

A library's principles live in `PRINCIPLE.md` at the root of that library: what it is for and what it does not do. The `principle` hooks make an agent read it the first time in a session it reads or edits a file under that library, and deny any edit of a `PRINCIPLE.md` unless the owner opened the session with `/do-principle`. msch's `owner-principle-changed` check fails a change to it without an `Owner-Said` trailer.

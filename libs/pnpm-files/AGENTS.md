# @r_masseater/pnpm-files

This workspace reads and changes the files of npm and pnpm for masseater's repository tools, so that no tool knows how one of those files is written.

- Never parse a file here. Call the reader that the file's own tool publishes.
- Keep one entry per upstream (`./npm`, `./pnpm`, `./node`), and put what only reads an already decoded manifest into the root entry.
- Answer a question about a manifest instead of handing out its pieces: `publicEntriesOf` returns the specifier and the files of each entry, so that no caller learns the forms that `exports` takes.

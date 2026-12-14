# Task: add the skill pages to the package's website

Our package `@acme/kit` lives in `packages/kit` of the GitHub repository `acme/mono` and ships agent skills in `skills/`. The package's website is the static directory `public/`, served from the root of the host, and it already has its own `index.html` and `robots.txt`.

Add a `build:site` script to `package.json` that puts a documentation page for every skill on that website, next to the existing files. Links in the skills to source files of the package, such as `../../src/index.ts`, must open that file on GitHub.

## Starting files and grading

The starting files are `SKILL`, `ENTRY`, `HOME` and `ROBOTS` in [the fixture](../../../src/skill-tasks.test.fixture.ts), written as `skills/setup/SKILL.md`, `src/index.ts`, `public/index.html` and `public/robots.txt` of a package named `@acme/kit` with no `repository`.

[The task check](../../../src/skill-tasks.test.ts) writes those files with a solution's script and `repository`, runs the script with `intent-book` on the `PATH`, and grades it: the script exits with 0, `public/index.html` and `public/robots.txt` are unchanged, `public/@acme/kit/setup/index.html` and `public/_intent-book/book.css` exist, and the setup page links to `https://github.com/acme/mono/blob/HEAD/packages/kit/src/index.ts`. `EMBED_SOLUTIONS.correct` passes; `outIntoSite`, `withLanding` and `withoutDirectory`, the mistakes the skill warns about, fail. To grade another attempt, add its script and `repository` to `EMBED_SOLUTIONS` and a case that expects `passes` to be true.

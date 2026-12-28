# @r_masseater/content-modules

This workspace lets TypeScript import the text formats that masseater designs, such as songs and project files, so that a repository with a new format writes only how to read it.

- Vite, Node.js and TypeScript each load a format in their own way. Keep those ways behind `defineFormat`, and never ask a format which of them is reading.
- A declaration is data: strings and places in the source. Do not add functions that build it.
- `.` and `./mapper` run on Node.js. `./declaration` also runs in a browser.

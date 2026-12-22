# @r_masseater/react-ui

masseater's shared look for React sites: buttons, badges, headings, the theme and its stylesheets, a horizontally scrolling chip row, and the Vite settings of screenshot tests. Every package a subpath needs besides `effect` is an optional peer dependency.

```sh
vp add @r_masseater/react-ui react effect
```

```ts
import { Button } from "@r_masseater/react-ui/button";
import { ScrollChipRow } from "@r_masseater/react-ui/skerm";

import "@r_masseater/react-ui/skerm.css";
```

`@r_masseater/react-ui/theme.css` and `@r_masseater/react-ui/styles.css` hold the theme, and `@r_masseater/react-ui/browser-test/vite` sets up Vitest browser tests that compare screenshots.

## Core Concepts

- **Theme**: the colors and styles shared by every site, loaded from the stylesheets.
- **Component**: a part such as `Button` or `ScrollChipRow`, imported from its own subpath.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/react-ui": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

[MIT](LICENSE)

# @r_masseater/react-ui

This workspace holds masseater's shared React UI: the components, the theme and its stylesheets, and the Vite settings of screenshot tests. Every dependency other than `effect` is an optional peer dependency used only by the subpaths that import it.

- `skerm` is the scrolling chip row that more than one site uses, and a browser entry. Keep the fade and the arrow buttons in CSS (scroll-driven animations); the component only reveals the current chip and pages the row. Do not read a theme: the stylesheet reads its own custom properties (`--skerm-*`) and falls back to system colors. Add a feature when a site needs it, not an option that no site uses.
- `browser-test/vite` holds the Vitest browser settings that make screenshots the same on every machine, with the fonts in `src/browser-test-fonts.conf`.

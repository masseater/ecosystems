# @r_masseater/skerm

This workspace holds the scrolling chip row that more than one site uses: the component, the stylesheet and the arithmetic that places the current chip.

- Keep the fade and the arrow buttons in CSS (scroll-driven animations). The component only reveals the current chip and pages the row.
- Do not read a theme here. The stylesheet defines its own custom properties with system-color defaults, and each site maps its theme onto them.
- Add a feature when a site needs it. Do not add options that no site uses.

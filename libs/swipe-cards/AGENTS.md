# @r_masseater/swipe-cards

This workspace is the `swipe` language of `@r_masseater/quorvane`: a deck of cards that a person judges by swiping, with a note on each card. `bin/swipe.ts` checks a draft, renders it as one HTML file and prints the guide for writing one. It stays private until another repository needs it.

Oxlint loads the same check as a rule from `jsPlugins: ["@r_masseater/swipe-cards/lint-plugin"]` with `swipe/draft`.

# Report a dish that is on the menu twice

## Task

Write the rule of a language `menu`, whose drafts list dishes with a name and a price, so that a second dish with the same name is reported at the place of its name.

## Fixture

A draft with the dishes Soup, Rice and Soup, one per line.

## Check

[The check](../../../src/draft/define-language.test.ts) gives the draft to `checkDraft` with each solution, under the describe block `skill task: define-language`.

- Expected: `MENU_SOLUTIONS.correct` reports one problem at the name of the third dish.
- The mistake the skill warns about: `MENU_SOLUTIONS.pointsAtTheDraft` returns an empty path, and the check finds the problem at the first brace of the menu.

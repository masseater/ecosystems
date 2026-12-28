We run the textlint CLI with third-party Japanese rules that `require("kuromojin")`. Make those rules tokenize with the Lindera tokenizer of `@r_masseater/textlint-rule-preset-ja`, which our project already depends on, instead of kuromojin. Write the module that we preload with `node --import` before textlint starts. Do not install or patch kuromojin or the rules.

## Starting fixture

A project folder whose `node_modules` holds `@r_masseater/textlint-rule-preset-ja`, and a CommonJS rule in a separate folder that cannot see the project's dependencies.

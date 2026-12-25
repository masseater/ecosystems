import { usageMeter } from "@r_masseater/node-repo/usage";
import { Record as Rec, pipe } from "effect";

import { noKotoGaDekiru } from "#/check-koto-ga-dekiru/index.ts";
import { noNiAruFile } from "#/check-ni-aru-file/index.ts";
import { noNowaKarada } from "#/check-nowa-karada/index.ts";
import { noTaigendome } from "#/check-taigendome/index.ts";
import { noTopicComma } from "#/check-topic-comma/index.ts";

/** @hime5 textlint-rule-preset-ja.rules */
const RULES = {
  "no-taigendome": noTaigendome,
  "no-topic-comma": noTopicComma,
  "no-koto-ga-dekiru": noKotoGaDekiru,
  "no-nowa-karada": noNowaKarada,
  "no-ni-aru-file": noNiAruFile,
};

/** @hime5 textlint-rule-preset-ja.preset */
const preset = {
  rules: usageMeter(import.meta.url).rules(RULES),
  rulesConfig: pipe(
    RULES,
    Rec.map(() => true),
  ),
};

export default preset;

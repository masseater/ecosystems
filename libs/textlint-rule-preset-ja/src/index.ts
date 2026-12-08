import { usageMeter } from "@r_masseater/node-repo/usage-meter";

import { noNiAruFile } from "#/check-ni-aru-file/index.ts";
import { noTaigendome } from "#/check-taigendome/index.ts";

/** @hime5 textlint-rule-preset-ja.preset Japanese writing rules that catch stiff phrasing, with usage metering on each rule. */
const preset = {
  rules: usageMeter(import.meta.url).rules({
    "no-taigendome": noTaigendome,
    "no-ni-aru-file": noNiAruFile,
  }),
  rulesConfig: { "no-taigendome": true, "no-ni-aru-file": true },
};

export default preset;

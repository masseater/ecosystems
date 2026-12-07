import { usageMeter } from "@r_masseater/masseater-utils/usage-meter";

import { noNiAruFile } from "#/check-ni-aru-file/index.ts";
import { noTaigendome } from "#/check-taigendome/index.ts";
import { yomiyasu } from "#/check-yomiyasu/index.ts";

const preset = {
  rules: usageMeter(import.meta.url).rules({
    yomiyasu,
    "no-taigendome": noTaigendome,
    "no-ni-aru-file": noNiAruFile,
  }),
  rulesConfig: { yomiyasu: true, "no-taigendome": true, "no-ni-aru-file": true },
};

export default preset;

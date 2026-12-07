import { usageMeter } from "@r_masseater/masseater-utils/usage-meter";

import { noNiAruFile } from "#/check-ni-aru-file/index.ts";
import { noTaigendome } from "#/check-taigendome/index.ts";

const preset = {
  rules: usageMeter(import.meta.url).rules({
    "no-taigendome": noTaigendome,
    "no-ni-aru-file": noNiAruFile,
  }),
  rulesConfig: { "no-taigendome": true, "no-ni-aru-file": true },
};

export default preset;

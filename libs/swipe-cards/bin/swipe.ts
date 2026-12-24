#!/usr/bin/env node
import { runLanguageCli } from "@r_masseater/quorvane/cli";

import { swipe } from "#/language.ts";
import manifest from "#package.json" with { type: "json" };

runLanguageCli(swipe, manifest.version);

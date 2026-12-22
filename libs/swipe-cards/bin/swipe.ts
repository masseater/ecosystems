#!/usr/bin/env node
import { runLanguageCli } from "@r_masseater/quorvane";

import { swipe } from "#/index.ts";
import manifest from "#package.json" with { type: "json" };

runLanguageCli(swipe, manifest.version);

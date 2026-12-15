#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { faviconSvg } from "../packages/pages/src/mark.ts";

const target = fileURLToPath(new URL("../packages/dashboard/public/favicon.svg", import.meta.url));

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== faviconSvg) {
    console.error("the favicon no longer matches the shared mark source; run npm run mark to regenerate it");
    process.exit(1);
  }
  console.log("mark: favicon.svg matches the shared mark source");
} else {
  writeFileSync(target, faviconSvg);
  console.log(`mark: wrote ${target}`);
}

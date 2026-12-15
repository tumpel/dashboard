#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const packagesDir = join(root, "packages");
const workspaces = readdirSync(packagesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

const compareVersions = (left, right) => {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index];
  }
  return 0;
};

const currentVersion = JSON.parse(readFileSync(join(packagesDir, workspaces[0], "package.json"), "utf8")).version;
const tags = git("tag", "--list", "v*", "--merged", "HEAD")
  .split("\n")
  .filter(Boolean)
  .map((tag) => tag.slice(1))
  .filter((version) => /^\d+\.\d+\.\d+$/.test(version))
  .sort(compareVersions);
const lastTag = tags.at(-1);
const base = lastTag ?? currentVersion;
const range = lastTag ? `v${lastTag}..HEAD` : "HEAD";

let breaking = false;
let feature = false;
let patch = false;
for (const record of git("log", range, "--format=%s%x1f%b%x1e").split("\x1e")) {
  const [subject, body = ""] = record.trim().split("\x1f");
  if (!subject) continue;
  const match = /^(\w+)(\([^)]*\))?(!)?:/.exec(subject);
  if (match?.[3] === "!" || /BREAKING[ -]CHANGE:/.test(body)) {
    breaking = true;
    break;
  }
  feature = feature || match?.[1] === "feat";
  patch = patch || match?.[1] === "fix" || match?.[1] === "perf";
}
const bump = breaking ? "major" : feature ? "minor" : patch ? "patch" : null;

if (bump) {
  const bumpVersion = (version) => {
    const [major, minor, prerelease] = version.split(".").map(Number);
    if (bump === "major") return `${major + 1}.0.0`;
    if (bump === "minor") return `${major}.${minor + 1}.0`;
    return `${major}.${minor}.${prerelease + 1}`;
  };
  const next = bumpVersion(base);
  for (const workspace of workspaces) {
    const manifestPath = join(packagesDir, workspace, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    manifest.version = next;
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  const lockPath = join(root, "package-lock.json");
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  for (const workspace of workspaces) {
    lock.packages[`packages/${workspace}`].version = next;
  }
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  console.log(next);
}

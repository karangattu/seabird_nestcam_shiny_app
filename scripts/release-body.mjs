#!/usr/bin/env node
// Generate the GitHub Release body for a tag.
//
// Primary source: the curated entry for that version in
// src/lib/release-notes.ts (the same highlights the in-app What's New
// dialog shows). Fallback, for versions predating that file: the
// Conventional Commit subjects between the previous tag and this one,
// grouped as Features / Bug fixes / Other changes.
//
// Usage: node scripts/release-body.mjs <tag-or-version> [--output <file>]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const [target, ...flags] = process.argv.slice(2);
if (!target) {
  console.error("Usage: node scripts/release-body.mjs <tag-or-version> [--output <file>]");
  process.exit(1);
}
const outputFlag = flags.indexOf("--output");
const outputPath = outputFlag >= 0 ? flags[outputFlag + 1] : null;

const version = target.replace(/^v/, "");
const tag = `v${version}`;

function git(...args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" });
}

function unescapeDoubleQuoted(s) {
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s;
  }
}

// Curated highlights for this version, or null if the version has no entry.
function curatedEntry() {
  const source = readFileSync(path.join(repoRoot, "src/lib/release-notes.ts"), "utf8");
  const versionMatch = new RegExp(`version:\\s*"${version.replace(/\./g, "\\.")}"`).exec(source);
  if (!versionMatch) return null;
  const rest = source.slice(versionMatch.index);
  const block = rest.slice(0, rest.search(/\n\s*version:\s*"/) >>> 0 || undefined);
  const date = /date:\s*"([^"]+)"/.exec(block)?.[1];
  const highlights = [];
  const pair = /title:\s*"((?:[^"\\]|\\.)*)"\s*,\s*body:\s*"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = pair.exec(block)) !== null) {
    highlights.push({ title: unescapeDoubleQuoted(m[1]), body: unescapeDoubleQuoted(m[2]) });
  }
  return highlights.length ? { date, highlights } : null;
}

function previousTag() {
  const tags = git("tag", "--sort=-v:refname").split("\n").map((t) => t.trim()).filter(Boolean);
  const i = tags.indexOf(tag);
  return i >= 0 ? tags[i + 1] ?? null : null;
}

function commitChangelog() {
  const prev = previousTag();
  const range = prev ? `${prev}..${tag}` : tag;
  const subjects = git("log", "--reverse", "--format=%s", range)
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s && !/^chore\(release\): bump version/.test(s));

  const groups = { Features: [], "Bug fixes": [], "Other changes": [] };
  for (const subject of subjects) {
    const conventional = /^(\w+)(?:\([^)]*\))?!?:\s*(.+)$/.exec(subject);
    const type = conventional?.[1];
    const text = conventional?.[2] ?? subject;
    if (type === "feat") groups.Features.push(text);
    else if (type === "fix") groups["Bug fixes"].push(text);
    else groups["Other changes"].push(text);
  }

  let markdown = `## Changes in ${version}\n`;
  for (const [name, items] of Object.entries(groups)) {
    if (!items.length) continue;
    markdown += `\n### ${name}\n` + items.map((item) => `- ${item}`).join("\n") + "\n";
  }
  if (!subjects.length) markdown += "\nNo changes recorded for this release.\n";
  return { markdown, prev };
}

function compareLink(prev) {
  try {
    const url = git("remote", "get-url", "origin").trim();
    const slug = /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/.exec(url)?.[1];
    if (slug && prev) return `\n**Full Changelog**: https://github.com/${slug}/compare/${prev}...${tag}\n`;
  } catch {}
  return "";
}

function downloads() {
  return [
    "## Downloads",
    "",
    `- Windows: \`Seabird-NestCam-Annotation-Setup-${version}.exe\``,
    `- macOS (Apple silicon): \`Seabird-NestCam-Annotation-${version}-arm64.dmg\``,
    `- macOS (Intel): \`Seabird-NestCam-Annotation-${version}-x64.dmg\``,
    "",
  ].join("\n");
}

let markdown;
const entry = curatedEntry();
if (entry) {
  markdown = `## What's new in ${version}\n`;
  for (const { title, body } of entry.highlights) {
    markdown += `\n### ${title}\n${body}\n`;
  }
  markdown += "\n" + compareLink(previousTag());
} else {
  const { markdown: changes, prev } = commitChangelog();
  markdown = changes + compareLink(prev);
}
markdown += downloads();

if (outputPath) {
  writeFileSync(path.resolve(outputPath), markdown);
} else {
  process.stdout.write(markdown);
}

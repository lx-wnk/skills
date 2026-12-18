#!/usr/bin/env node
// Registry sync + conformance validator for the skills repo.
//
// Reads every skills/<name>/SKILL.md, validates its frontmatter against the
// agentskills.io standard, asserts the hand-maintained README skill table lists
// exactly the real skill set, and regenerates the machine-readable registry:
//   - skills.json            (repo root, committed — authoritative manifest)
//   - outputs/index.md       (Agent-Context skills/index.md format)
//   - outputs/skills-lock.json (Agent-Dashboard lock, skills.sh add model)
//
// Usage:
//   node scripts/sync-registry.mjs            write all artifacts
//   node scripts/sync-registry.mjs --check    validate + fail if skills.json is stale (CI), no writes
//   node scripts/sync-registry.mjs --index-out <path> --lock-out <path>
//                                             override output paths (e.g. sibling repos)

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const REPO = "lx-wnk/skills";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKILLS_DIR = join(ROOT, "skills");

// agentskills.io constraints
const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/; // lowercase, hyphens, no leading/trailing/double hyphen
const NAME_MAX = 64;
const DESC_MAX = 1024;
const DESC_WARN = 950; // soft limit: long descriptions get shortened in agent skill listings
const INDEX_DESC_MAX = 160; // max chars for a description cell in the generated index.md

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  const val = i !== -1 ? args[i + 1] : undefined;
  // reject a missing value or the next flag being mistaken for this flag's value
  return val && !val.startsWith("--") ? val : fallback;
};
const INDEX_OUT = resolve(ROOT, flag("--index-out", "outputs/index.md"));
const LOCK_OUT = resolve(ROOT, flag("--lock-out", "outputs/skills-lock.json"));
const MANIFEST_OUT = join(ROOT, "skills.json");
const README_OUT = join(ROOT, "README.md");

function version() {
  const raw = process.env.SKILLS_VERSION ?? gitDescribe();
  // Accept a clean release tag (vX.Y.Z) or a distance-honest describe
  // (vX.Y.Z-N-gSHA). Anything else — incl. a hostile git tag — falls back, so the
  // value written into skills-lock.json's ref/install is always a safe git ref.
  return /^v?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(raw) ? raw : "0.0.0-dev";
}

function gitDescribe() {
  try {
    // No --abbrev=0: keep the -N-gSHA distance suffix so a post-tag commit is
    // honestly "ahead of the tag" rather than silently claiming the bare tag.
    // execFileSync (no shell) — fixed args, no injection surface.
    return execFileSync("git", ["describe", "--tags"], {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return "0.0.0-dev";
  }
}

// Minimal YAML frontmatter parser — handles single-line scalars, single/double
// quotes, and block scalars (`>-`, `|`). Sufficient for SKILL.md frontmatter.
function parseFrontmatter(text, file) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) throw new Error(`${file}: missing or malformed YAML frontmatter`);
  const lines = m[1].split("\n");
  const data = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const kv = line.match(/^([A-Za-z][\w-]*):\s?(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2];
    if (val === ">-" || val === ">" || val === "|" || val === "|-") {
      const block = [];
      while (i + 1 < lines.length && (lines[i + 1].startsWith("  ") || lines[i + 1].trim() === "")) {
        block.push(lines[++i].trim());
      }
      val = block.join(" ").replace(/\s+/g, " ").trim();
    } else {
      val = stripQuotes(val.trim());
    }
    data[key] = val;
  }
  return data;
}

function stripQuotes(s) {
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  return s;
}

function firstSentence(desc) {
  const cut = desc.split(/(?<=[.!?])\s/)[0];
  return cut.length > INDEX_DESC_MAX ? cut.slice(0, INDEX_DESC_MAX - 1).trimEnd() + "…" : cut;
}

// Every relative Markdown link in SKILL.md and references/*.md must resolve to a local file.
// Fenced code blocks and inline code are skipped — they hold example snippets, not links.
function brokenLinks(file) {
  const broken = [];
  let fence = null; // opening marker of the current fenced block, e.g. "```" or "````"
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      const f = line.match(/^\s*(`{3,}|~{3,})/);
      if (f) {
        if (!fence) fence = f[1];
        else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
        return;
      }
      if (fence) return;
      for (const m of line.replace(/`[^`]*`/g, "").matchAll(/\]\(([^)\s]+)[^)]*\)/g)) {
        if (/^([a-z][a-z0-9+.-]*:|[#/<])/i.test(m[1])) continue; // URL scheme, anchor, root-absolute
        const target = m[1].split(/[#?]/)[0];
        if (target && !existsSync(resolve(dirname(file), decodeURIComponent(target)))) {
          broken.push(`${i + 1}: broken link '${m[1]}' (no such file)`);
        }
      }
    });
  return broken;
}

function loadSkills() {
  const dirs = readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const errors = [];
  const warnings = [];
  const skills = [];

  for (const dir of dirs) {
    const file = join(SKILLS_DIR, dir, "SKILL.md");
    if (!existsSync(file)) {
      errors.push(`${dir}/: no SKILL.md`);
      continue;
    }
    let fm;
    try {
      fm = parseFrontmatter(readFileSync(file, "utf8"), `skills/${dir}/SKILL.md`);
    } catch (e) {
      errors.push(e.message);
      continue;
    }
    const where = `skills/${dir}/SKILL.md`;

    if (!fm.name) errors.push(`${where}: missing required field 'name'`);
    else {
      if (!NAME_RE.test(fm.name))
        errors.push(
          `${where}: name '${fm.name}' violates naming rules (lowercase, hyphens, no leading/trailing/double hyphen)`,
        );
      if (fm.name.length > NAME_MAX) errors.push(`${where}: name exceeds ${NAME_MAX} chars`);
      if (fm.name !== dir) errors.push(`${where}: name '${fm.name}' must match directory '${dir}'`);
    }
    if (!fm.description) errors.push(`${where}: missing required field 'description'`);
    else if (fm.description.length > DESC_MAX)
      errors.push(`${where}: description ${fm.description.length} chars exceeds ${DESC_MAX}`);
    else if (fm.description.length > DESC_WARN)
      warnings.push(
        `${where}: description ${fm.description.length} chars exceeds ${DESC_WARN} — trim, listings get shortened`,
      );
    if (!fm["allowed-tools"]) errors.push(`${where}: missing required field 'allowed-tools'`);

    const refsDir = join(SKILLS_DIR, dir, "references");
    const mdFiles = [file].concat(
      existsSync(refsDir)
        ? readdirSync(refsDir)
            .filter((f) => f.endsWith(".md"))
            .map((f) => join(refsDir, f))
        : [],
    );
    for (const md of mdFiles) {
      for (const b of brokenLinks(md)) errors.push(`${rel(md)}:${b}`);
    }

    skills.push({
      name: fm.name || dir,
      description: fm.description || "",
      path: `skills/${dir}`,
      license: fm.license || "MIT",
      userInvocable: fm["user-invocable"] !== "false", // optional, defaults to true; parser emits strings only
    });
  }

  return { skills, errors, warnings };
}

// The README "Available Skills" table is hand-maintained (not generated). Assert it
// lists exactly the real skill set — every skill has one row, no row points at a
// missing skill, no duplicates. Table rows start with `| [name](skills/name/SKILL.md)`;
// anchoring to line-start `|` ignores inline prose links to a SKILL.md.
function checkReadmeTable(skills) {
  const problems = [];
  if (!existsSync(README_OUT)) return ["README.md missing"];

  const rowRe = /^\|\s*\[[^\]]+\]\(skills\/([a-z0-9-]+)\/SKILL\.md\)/gm;
  const listed = [...readFileSync(README_OUT, "utf8").matchAll(rowRe)].map((m) => m[1]);
  const names = new Set(skills.map((s) => s.name));
  const seen = new Set();

  for (const n of listed) {
    if (!names.has(n)) problems.push(`README skill table lists '${n}', which has no skills/${n}/ directory`);
    else if (seen.has(n)) problems.push(`README skill table lists '${n}' more than once`);
    seen.add(n);
  }
  for (const s of skills) {
    if (!seen.has(s.name)) problems.push(`skills/${s.name}/ is missing from the README skill table`);
  }
  return problems;
}

function buildManifest(skills, ver) {
  return {
    name: REPO,
    version: ver,
    license: "MIT",
    standard: "agentskills.io",
    skills: skills.map((s) => ({
      name: s.name,
      description: s.description,
      path: s.path,
      license: s.license,
    })),
  };
}

function buildIndexMd(skills) {
  const header = [
    "# Skills Index",
    "",
    "<!-- Generated by scripts/sync-registry.mjs — do not edit by hand. -->",
    "<!-- Skills are loaded on-demand when task keywords match their triggers. -->",
    "",
    "| Skill | Triggers | Description |",
    "| ----- | -------- | ----------- |",
  ];
  const rows = skills.map((s) => {
    const trigger = s.userInvocable ? `\`/${s.name}\`` : "auto";
    return `| ${s.name} | ${trigger} | ${firstSentence(s.description).replace(/\|/g, "\\|")} |`;
  });
  return header.concat(rows).join("\n") + "\n";
}

function buildLock(skills, ver) {
  return {
    lockfileVersion: 1,
    source: { type: "git", repo: REPO, ref: ver },
    skills: skills.map((s) => ({
      name: s.name,
      path: s.path,
      install: `${REPO}@${s.name}`,
    })),
  };
}

function writeFileEnsured(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const CLEAN_RELEASE = /^v?\d+\.\d+\.\d+$/;
const rel = (path) => path.replace(ROOT + "/", "");

// Drift gate for `--check`. skills.json is the committed authority: its content is
// compared version-agnostically (HEAD may sit ahead of the last tag) while the
// committed version itself must be a clean release tag — dev/distance versions
// must never be committed. index.md / skills-lock.json are gated only when their
// path was passed explicitly (a committed sibling-repo target), not the gitignored
// outputs/ defaults.
function checkDrift(manifest, indexMd, lock) {
  const drift = [];

  if (!existsSync(MANIFEST_OUT)) {
    drift.push("skills.json missing — run `npm run sync`");
  } else {
    const committed = JSON.parse(readFileSync(MANIFEST_OUT, "utf8"));
    const fresh = JSON.parse(manifest);
    const withoutVersion = ({ version, ...rest }) => rest;
    if (JSON.stringify(withoutVersion(committed)) !== JSON.stringify(withoutVersion(fresh))) {
      drift.push("skills.json content is stale — run `npm run sync`");
    }
    if (!CLEAN_RELEASE.test(committed.version)) {
      drift.push(
        `skills.json version "${committed.version}" is not a clean release tag — re-sync at release with SKILLS_VERSION=vX.Y.Z`,
      );
    }
  }

  const explicitTargets = [
    [args.includes("--index-out"), INDEX_OUT, indexMd],
    [args.includes("--lock-out"), LOCK_OUT, lock],
  ];
  for (const [explicit, path, content] of explicitTargets) {
    if (explicit && existsSync(path) && readFileSync(path, "utf8") !== content) {
      drift.push(`${rel(path)} is stale — run \`npm run sync\``);
    }
  }

  return drift;
}

function main() {
  const { skills, errors, warnings } = loadSkills();
  const allErrors = errors.concat(checkReadmeTable(skills));

  if (warnings.length) console.warn("! Warnings:\n" + warnings.map((w) => `  - ${w}`).join("\n"));

  if (allErrors.length) {
    console.error("✗ Conformance errors:\n" + allErrors.map((e) => `  - ${e}`).join("\n"));
    process.exit(1);
  }

  const ver = version();
  const manifest = JSON.stringify(buildManifest(skills, ver), null, 2) + "\n";
  const indexMd = buildIndexMd(skills);
  const lock = JSON.stringify(buildLock(skills, ver), null, 2) + "\n";

  if (CHECK) {
    const drift = checkDrift(manifest, indexMd, lock);
    if (drift.length) {
      console.error("✗ registry out of date:\n" + drift.map((d) => `  - ${d}`).join("\n"));
      process.exit(1);
    }
    console.log(`✓ ${skills.length} skills valid, registry in sync.`);
    return;
  }

  writeFileEnsured(MANIFEST_OUT, manifest);
  writeFileEnsured(INDEX_OUT, indexMd);
  writeFileEnsured(LOCK_OUT, lock);

  console.log(`✓ ${skills.length} skills valid (version ${ver}).`);
  console.log(`  wrote ${MANIFEST_OUT.replace(ROOT + "/", "")}`);
  console.log(`  wrote ${INDEX_OUT.replace(ROOT + "/", "")}`);
  console.log(`  wrote ${LOCK_OUT.replace(ROOT + "/", "")}`);
}

main();

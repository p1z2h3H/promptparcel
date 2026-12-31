import { countTokens } from "gpt-tokenizer/encoding/o200k_base";
import ignore from "ignore";
import { zipSync, strToU8 } from "fflate";

const utf8 = new TextEncoder();
const plain = { disallowedSpecial: new Set() };
export const tokens = (text) => countTokens(text, plain);
export const bytes = (text) => utf8.encode(text).length;

const blockedNames = new Set(
  (
    ".git .svn .hg .aws .ssh .gnupg .npmrc .netrc .pypirc .docker .kube " +
    ".git-credentials credentials.json id_rsa id_ecdsa id_ed25519 id_dsa secrets.json secrets.yaml secrets.yml " +
    "node_modules __pycache__ .venv venv .next dist build target .cache"
  ).split(" "),
);
const sensitive =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{24,}/;
export function blocked(name) {
  const parts = name.toLowerCase().split("/");
  return (
    parts.some(
      (part) =>
        blockedNames.has(part) ||
        part.startsWith(".env") ||
        !part ||
        part === "." ||
        part === "..",
    ) || /\.(?:pem|key|p12|pfx|jks|keystore|kdbx)$/i.test(name)
  );
}

function ticks(text, min) {
  let n = min;
  for (const m of text.matchAll(/\x60+/g)) n = Math.max(n, m[0].length + 1);
  return "\x60".repeat(n);
}
export function blockFor(name, text) {
  const fence = ticks(text, 3),
    quote = ticks(name, 1);
  return (
    "## " +
    quote +
    JSON.stringify(name) +
    quote +
    "\n\n" +
    fence +
    "\n" +
    text +
    "\n" +
    fence +
    "\n\n"
  );
}
const decode = async (file) =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    await file.arrayBuffer(),
  );

async function rules(entries) {
  const table = new Map();
  const candidates = entries.filter(
    (e) => e.name.split("/").at(-1) === ".gitignore" && !blocked(e.name),
  );
  candidates.sort((a, b) => a.name.length - b.name.length);
  for (const { name, file } of candidates) {
    if (file.size > 256000 || table.size >= 300) throw Error("ignoreError");
    const prefix = name.slice(0, -10);
    if (table.has(prefix)) continue;
    // A child rule cannot re-include a file under an excluded parent directory.
    if (
      prefix &&
      [...table.entries()].some(
        ([base, rules]) =>
          prefix.startsWith(base) && rules.ignores(prefix.slice(base.length)),
      )
    )
      continue;
    try {
      const contents = await decode(file);
      table.set(prefix, ignore({ ignorecase: false }).add(contents));
    } catch {
      throw Error("ignoreError");
    }
  }
  return (path) => {
    let base = "",
      ignored = false;
    // Evaluate the closest .gitignore last and keep rules relative to its folder.
    for (const element of path.split("/")) {
      const rule = table.get(base);
      if (rule) {
        const hit = rule.test(path.slice(base.length));
        if (hit.ignored) ignored = true;
        if (hit.unignored) ignored = false;
      }
      base += element + "/";
    }
    return ignored;
  };
}

export async function prepare(entries, progress = () => {}) {
  if (entries.length > 60000) throw Error("tooMany");
  const ignored = await rules(entries);
  const outputs = new Set();
  for (const { name, file } of entries) {
    if (
      !/(^|\/)manifest\.json$/.test(name) ||
      file.size > 1000000 ||
      blocked(name) ||
      ignored(name)
    )
      continue;
    try {
      const meta = JSON.parse(await decode(file));
      if (meta?.generator === "PromptParcel" && Array.isArray(meta.parts)) {
        outputs.add(name.slice(0, -"manifest.json".length));
      }
    } catch {
      // Unrelated manifests still pass through normal UTF-8 and content checks.
    }
  }
  const seen = new Set(),
    rows = [],
    summary = {};
  let total = 0,
    ready = 0,
    last = 0;
  for (const { name, file } of entries) {
    let status = "",
      block;
    if (seen.has(name)) status = "duplicate";
    else if (blocked(name)) status = "blocked";
    else if (ignored(name)) status = "ignored";
    else if (
      outputs.has(name.slice(0, name.lastIndexOf("/") + 1)) &&
      /(^|\/)(manifest\.json|part-\d+\.md)$/.test(name)
    )
      status = "previous";
    else if (file.size > 1000000) status = "too-large";
    else if (total + file.size > 12000000 || ready >= 3000)
      status = "total-size-cap";
    seen.add(name);
    if (!status) {
      let text;
      try {
        text = await decode(file);
      } catch (e) {
        status = e instanceof TypeError ? "invalid-utf8" : "unreadable";
      }
      if (!status && text.includes("\0")) status = "binary";
      if (!status && sensitive.test(text)) status = "sensitive-pattern";
      if (!status) {
        total += file.size;
        ready++;
        block = blockFor(name, text);
      }
    }
    if (status) summary[status] = (summary[status] || 0) + 1;
    // Keep generated directories out of the file list while reporting totals.
    if (
      !status ||
      !/(^|\/)(\.git|node_modules|\.venv|__pycache__|dist|build|target|\.next|\.cache)\//i.test(
        name,
      )
    ) {
      rows.push({
        id: rows.length,
        name,
        status,
        block,
        tokens: block ? tokens(block) : 0,
        bytes: block ? bytes(block) : 0,
      });
    }
    if (Date.now() - last > 120) {
      progress(seen.size, entries.length);
      last = Date.now();
    }
  }
  return { rows, summary, count: entries.length };
}

export function makePlan(
  rows,
  { budget, unit, ids, split },
  cache = new Map(),
) {
  if (
    !Number.isInteger(budget) ||
    budget < 1 ||
    budget > 100000000 ||
    !["tokens", "bytes"].includes(unit)
  )
    throw Error("invalid");
  const groups = [],
    skipped = [],
    used = new Set();
  for (const id of ids) {
    const row = rows[id];
    if (!row || row.status || used.has(id)) continue;
    used.add(id);
    let part = groups.at(-1);
    const size = row[unit];
    if (size > budget || (!split && part && size + part.size > budget)) {
      skipped.push(id);
      continue;
    }
    if (!part || part.size + size > budget) {
      part = { ids: [], size: 0 };
      groups.push(part);
    }
    part.ids.push(id);
    part.size += size;
  }
  for (const part of groups) {
    if (unit === "tokens") {
      const key = part.ids.join(",");
      if (!cache.has(key)) {
        if (cache.size >= 500) cache.clear();
        cache.set(key, tokens(content(rows, part)));
      }
      part.size = cache.get(key);
    }
    if (part.size > budget) throw Error("verification");
  }
  return { groups, skipped, budget, unit };
}
export const content = (rows, group) =>
  group.ids.map((id) => rows[id].block).join("");
export function archive(rows, plan) {
  const files = Object.create(null),
    metadata = [];
  const { groups, unit, budget } = plan;
  for (const [index, group] of groups.entries()) {
    const text = content(rows, group);
    const size = unit === "tokens" ? tokens(text) : bytes(text);
    if (size > budget || size !== group.size) throw Error("verification");
    files["part-" + String(index + 1).padStart(3, "0") + ".md"] = strToU8(text);
    for (const id of group.ids) {
      const row = rows[id];
      metadata.push({
        path: row.name,
        status: "included",
        part: index + 1,
        size: row[unit],
      });
    }
  }
  // The exported manifest deliberately omits names of unselected and blocked files.
  files["manifest.json"] = strToU8(
    JSON.stringify(
      {
        generator: "PromptParcel",
        unit: unit === "tokens" ? "o200k_base" : "bytes",
        budget,
        parts: groups.map((g) => g.size),
        files: metadata,
        overBudget: plan.skipped.length,
      },
      null,
      2,
    ) + "\n",
  );
  return zipSync(files, { level: 5 });
}

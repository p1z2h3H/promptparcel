import test from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import {
  prepare,
  makePlan,
  blockFor,
  bytes,
  tokens,
  content,
  archive,
} from "../src/core.js";
const row = (name, text) => ({ name, file: new Blob([text]) });
test("ignored directories stay ignored even with a child negation", async () => {
  const { rows } = await prepare([
    row("secret/.gitignore", "!key.txt"),
    row(".gitignore", "secret/"),
    row("secret/key.txt", "test"),
  ]);
  assert.equal(rows[2].status, "ignored");
});
test("detects previous exports without hiding unrelated Markdown", async () => {
  const { rows } = await prepare([
    row("last/part-001.md", "old"),
    row(
      "last/manifest.json",
      JSON.stringify({ generator: "PromptParcel", parts: [10] }),
    ),
    row("last/notes.md", "notes"),
    row("manifest.json", "{}"),
    row("part-001.md", "current"),
  ]);
  assert.deepEqual(
    rows.map((f) => f.status),
    ["previous", "previous", "", "", ""],
  );
});
const example = [
  row("hello.py", "print('你好世界')"),
  row("help.txt", "this is optional"),
  row("a.ts", "1"),
];

test("byte count includes the heading and fence", async () => {
  const { rows } = await prepare(example);
  const cap = rows[0].bytes;
  const plan = makePlan(rows, {
    ids: [0, 1, 2],
    budget: cap,
    unit: "bytes",
    split: false,
  });
  assert.equal(bytes(content(rows, plan.groups[0])), cap);
  assert.deepEqual(plan.skipped, [1, 2]);
  assert.match(blockFor("x", "\x60".repeat(6)), /\x60{7}\n/);
});
test("oversized input does not hide later files", async () => {
  const { rows } = await prepare(example);
  const plan = makePlan(rows, {
    ids: [0, 1, 2],
    budget: rows[2].bytes,
    unit: "bytes",
    split: false,
  });
  assert.deepEqual(plan.groups[0].ids, [2]);
  assert.deepEqual(plan.skipped, [0, 1]);
});
test("token cap includes literal special tokens and Unicode", async () => {
  assert.equal(tokens("x你好"), 2);
  assert.equal(tokens("<|endoftext|>"), 7);
  const { rows } = await prepare([...example, row("foo", "<|endoftext|>")]);
  const budget = Math.max(...rows.map((f) => f.tokens));
  const plan = makePlan(rows, {
    ids: [1, 2, 0, 3],
    budget,
    unit: "tokens",
    split: true,
  });
  assert.equal(plan.skipped.length, 0);
  assert.deepEqual(
    plan.groups.flatMap((g) => g.ids),
    [1, 2, 0, 3],
  );
  for (const g of plan.groups) assert.ok(tokens(content(rows, g)) <= budget);
});
test("rejects invalid limits", () => {
  for (const budget of [0, 0.5, NaN, 100000001])
    assert.throws(() => makePlan([], { budget, ids: [], unit: "bytes" }));
});
test("root and nested ignore patterns work before reading source", async () => {
  const { rows } = await prepare([
    row(".gitignore", "*.log\nbuild-*\n!keep.log"),
    row("src/.gitignore", "secret.txt"),
    row("x.log", ""),
    row("keep.log", ""),
    row("src/secret.txt", ""),
    row("secret.txt", ""),
    row("build-example/main.ts", ""),
  ]);
  assert.deepEqual(
    rows.map((f) => f.status),
    ["", "", "ignored", "", "ignored", "", "ignored"],
  );
});
test("do not import common secrets, malformed UTF-8, binary or duplicates", async () => {
  const { rows, summary } = await prepare([
    row(".env.local", "demo"),
    row("src/private.PEM", "demo"),
    row("config", "-----BEGIN OPENSSH PRIVATE KEY-----"),
    row("npm.txt", "ghp_" + "x".repeat(36)),
    row("broken", Uint8Array.of(255)),
    row("binary", "\0"),
    row("binary", "other"),
    row("node_modules/demo/lib.js", "hidden"),
  ]);
  assert.deepEqual(
    rows.map((f) => f.status),
    [
      "blocked",
      "blocked",
      "sensitive-pattern",
      "sensitive-pattern",
      "invalid-utf8",
      "binary",
      "duplicate",
    ],
  );
  assert.equal(summary.blocked, 3);
  assert.ok(rows.every((f) => !f.block));
});
test("exported ZIP matches the preview and discloses no excluded filenames", async () => {
  const { rows } = await prepare([...example, row(".env.local", "hidden")]);
  const plan = makePlan(rows, {
    ids: [0, 2, 2, 3],
    budget: 50,
    unit: "bytes",
    split: true,
  });
  const zip = unzipSync(archive(rows, plan));
  const manifest = JSON.parse(strFromU8(zip["manifest.json"]));
  assert.deepEqual(
    manifest.files.map((f) => f.path),
    ["hello.py", "a.ts"],
  );
  assert.equal(strFromU8(zip["part-001.md"]), content(rows, plan.groups[0]));
  assert.equal(manifest.parts[0], zip["part-001.md"].length);
  assert.ok(!JSON.stringify(manifest).includes(".env"));
});

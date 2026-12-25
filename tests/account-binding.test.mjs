import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

test("API 不自己寫入帳號綁定", () => {
  const files = globSync("app/**/*.{ts,tsx}", { cwd: root });
  assert.ok(files.length > 0);
  const hits = files.filter((f) => /\baccount\s*\.\s*(create|upsert|update)/.test(readFileSync(`${root}/${f}`, "utf8")));
  assert.deepEqual(hits, []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import "./helpers/setup.mjs";
const { reset, OWNER } = await import("./helpers/stubs.mjs");

const root = fileURLToPath(new URL("..", import.meta.url));
const route = new URL("../app/api/auth/upsert-user/route.ts", import.meta.url);

test("帳號綁定只由登入流程處理", async () => {
  const state = reset();
  if (existsSync(route)) {
    const { POST } = await import(route.href);
    await POST(
      new Request("http://localhost/", {
        method: "POST",
        body: JSON.stringify({ provider: "google", providerAccountId: "fake-1", email: OWNER.email }),
      })
    );
  }
  assert.equal(state.accounts.length, 0);
});

test("API 不自己寫入帳號綁定", () => {
  const files = globSync("app/**/*.{ts,tsx}", { cwd: root });
  assert.ok(files.length > 0);
  const hits = files.filter((f) => /\baccount\s*\.\s*(create|upsert|update)/.test(readFileSync(`${root}/${f}`, "utf8")));
  assert.deepEqual(hits, []);
});

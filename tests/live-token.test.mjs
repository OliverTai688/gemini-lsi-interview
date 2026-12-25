import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import "./helpers/setup.mjs";
const { reset, OWNER, SESSION_ID } = await import("./helpers/stubs.mjs");

const root = fileURLToPath(new URL("..", import.meta.url));
const route = new URL("../app/api/session/[id]/live-token/route.ts", import.meta.url).href;
const FAKE = "fake-server-value";

const call = async () => {
  const { POST } = await import(route);
  return POST(new Request("http://localhost/", { method: "POST" }), {
    params: Promise.resolve({ id: SESSION_ID }),
  });
};

let state;
beforeEach(() => {
  state = reset();
  state.signedInAs = OWNER;
  delete process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
  process.env.GOOGLE_API_KEY = FAKE;
});

test("瀏覽器端不讀伺服器設定", () => {
  const files = globSync("{app,components,context,lib,messages}/**/*.{ts,tsx}", { cwd: root });
  assert.ok(files.length > 0);
  const hits = files.filter((f) => {
    const code = readFileSync(`${root}/${f}`, "utf8");
    return !f.startsWith("app/api/") && /process\.env\.\w*API_KEY/.test(code);
  });
  assert.deepEqual(hits, []);
});

test("本人拿到短期通行碼，回應不含設定值", async () => {
  const res = await call();
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(text), { token: "auth_tokens/fake" });
  assert.ok(!text.includes(FAKE));
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("通行碼只能開一場，模型、設定和期限固定", async () => {
  const start = Date.now();
  await call();
  const { config } = state.tokenRequests[0];
  assert.equal(config.uses, 1);
  assert.ok(config.liveConnectConstraints.model);
  assert.deepEqual(config.liveConnectConstraints.config.responseModalities, ["AUDIO"]);
  assert.ok(config.liveConnectConstraints.config.systemInstruction.length > 0);
  assert.equal(config.lockAdditionalFields, undefined);
  assert.ok(Date.parse(config.newSessionExpireTime) - start <= 61_000);
  assert.ok(Date.parse(config.expireTime) - start <= 30 * 60_000 + 1_000);
});

test("沒有設定時回 503，不呼叫 AI", async () => {
  delete process.env.GOOGLE_API_KEY;
  const res = await call();
  assert.equal(res.status, 503);
  assert.equal(state.aiCalls, 0);
});

test("只有舊設定名稱時，伺服器端照常使用", async () => {
  delete process.env.GOOGLE_API_KEY;
  process.env.NEXT_PUBLIC_GOOGLE_API_KEY = "fake-old-name";
  const res = await call();
  assert.equal(res.status, 200);
  assert.equal(state.aiClients.at(-1).apiKey, "fake-old-name");
});

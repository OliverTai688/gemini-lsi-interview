import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import "./helpers/setup.mjs";
const { reset, OWNER, OTHER, SESSION_ID } = await import("./helpers/stubs.mjs");

const load = (p) => import(new URL(`../app/api/${p}/route.ts`, import.meta.url).href);
const session = await load("session/[id]");
const stream = await load("session/[id]/stream");
const liveTurn = await load("session/[id]/live-turn");
const summary = await load("session/[id]/summary");
const transcript = await load("session/[id]/transcript");
const liveToken = await load("session/[id]/live-token");
const addTurn = await load("transcript");

const ctx = (id) => ({ params: Promise.resolve({ id }) });
const get = () => new Request("http://localhost/");
const post = (body) =>
  new Request("http://localhost/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const endpoints = {
  "GET session": (id) => session.GET(get(), ctx(id)),
  "GET stream": (id) => stream.GET(get(), ctx(id)),
  "POST live-turn": (id) => liveTurn.POST(post({ userText: "問", aiText: "答" }), ctx(id)),
  "POST live-token": (id) => liveToken.POST(post({}), ctx(id)),
  "GET summary": (id) => summary.GET(get(), ctx(id)),
  "POST summary": (id) => summary.POST(post({}), ctx(id)),
  "GET transcript": (id) => transcript.GET(get(), ctx(id)),
  "POST transcript": (id) => transcript.POST(post({ text: "問" }), ctx(id)),
  "POST /api/transcript": (id) => addTurn.POST(post({ sessionId: id, speaker: "user", text: "問" })),
};

process.env.GOOGLE_API_KEY = "fake-server-value";

let state;
beforeEach(() => {
  state = reset();
});

for (const [name, call] of Object.entries(endpoints)) {
  const cases = [
    ["沒登入", null, SESSION_ID, 401],
    ["不是本人", OTHER, SESSION_ID, 404],
    ["帳號不存在", { email: "nobody@example.test" }, SESSION_ID, 401],
    ["編號不存在", OWNER, "d".repeat(24), 404],
    ["編號格式不對", OWNER, "abc", 404],
  ];
  for (const [who, user, id, status] of cases) {
    test(`${name}：${who}回 ${status}`, async () => {
      state.signedInAs = user;
      const before = JSON.stringify([state.sessions, state.turns]);
      const res = await call(id);
      const text = await res.text();
      assert.equal(res.status, status);
      assert.ok(!text.includes("虛構"), "回應不能帶出訪談內容");
      assert.equal(JSON.stringify([state.sessions, state.turns]), before, "資料不能被改動");
      assert.equal(state.aiCalls, 0, "不能呼叫 AI");
    });
  }

  test(`${name}：本人照常使用`, async () => {
    state.signedInAs = OWNER;
    const res = await call(SESSION_ID);
    assert.equal(res.status, 200);
  });
}

test("本人讀得到逐字稿內容", async () => {
  state.signedInAs = OWNER;
  const data = await (await transcript.GET(get(), ctx(SESSION_ID))).json();
  assert.equal(data.title, "虛構訪談");
  assert.deepEqual(data.messages.map((m) => m.content), ["虛構逐字稿"]);
});

test("本人的對話照常存檔", async () => {
  state.signedInAs = OWNER;
  await liveTurn.POST(post({ userText: "問", aiText: "答" }), ctx(SESSION_ID));
  assert.deepEqual(state.turns.slice(1).map((t) => [t.speaker, t.text]), [["user", "問"], ["assistant", "答"]]);
});

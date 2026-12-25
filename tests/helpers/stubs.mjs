// 登入、資料庫、AI 的替身。資料全部虛構，不連任何外部服務。
export const OWNER = { id: "a".repeat(24), email: "owner@example.test", name: "測試甲" };
export const OTHER = { id: "b".repeat(24), email: "other@example.test", name: "測試乙" };
export const SESSION_ID = "c".repeat(24);

let state;
export function reset() {
  state = {
    signedInAs: null,
    users: [{ ...OWNER }, { ...OTHER }],
    accounts: [],
    sessions: [{ id: SESSION_ID, userId: OWNER.id, title: "虛構訪談", summary: { life_theme: "虛構摘要" } }],
    turns: [
      { id: "t1", sessionId: SESSION_ID, speaker: "user", text: "虛構逐字稿", replied: false, createdAt: new Date(0) },
    ],
    aiCalls: 0,
    aiClients: [],
    tokenRequests: [],
  };
  return state;
}
reset();

const match = (row, where) => Object.entries(where).every(([k, v]) => v === undefined || row[k] === v);
const table = (name) => ({
  findUnique: async ({ where, include }) => {
    const row = state[name].find((r) => match(r, where));
    if (!row) return null;
    return include?.turns ? { ...row, turns: state.turns.filter((t) => t.sessionId === row.id) } : { ...row };
  },
  findFirst: async ({ where }) => state[name].find((r) => match(r, where)) ?? null,
  create: async ({ data }) => {
    const row = { id: `new-${state[name].length}`, createdAt: new Date(0), ...data };
    state[name].push(row);
    return row;
  },
  update: async ({ where, data }) => Object.assign(state[name].find((r) => match(r, where)), data),
});

export const prisma = {
  user: table("users"),
  account: table("accounts"),
  session: table("sessions"),
  turn: table("turns"),
};

export const auth = async () => (state.signedInAs ? { user: { ...state.signedInAs } } : null);

export default class OpenAI {
  responses = {
    create: async () => {
      state.aiCalls++;
      return { output_text: '{"life_theme":"新的虛構摘要"}' };
    },
  };
}

export const Modality = { AUDIO: "AUDIO" };

export class GoogleGenAI {
  constructor(options) {
    state.aiClients.push(options);
  }
  authTokens = {
    create: async (params) => {
      state.aiCalls++;
      state.tokenRequests.push(params);
      return { name: "auth_tokens/fake" };
    },
  };
  models = {
    generateContentStream: async function* () {
      state.aiCalls++;
      yield { text: "虛構回覆" };
    },
  };
}

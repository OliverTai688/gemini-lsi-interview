<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# 生命故事訪談（gemini-lsi-interview）

使用者用 Google 登入，和 Gemini Live 做生命故事語音訪談，結束後看逐字稿與摘要。用繁體中文溝通與撰寫文件。

## 指令

```bash
npm run dev      # 本機開發
npm run lint
npm test         # node --test，不連外部服務
npm run build
```

- 目前有兩份鎖檔（`package-lock.json`、`pnpm-lock.yaml`）。改 `next`、`react`、`react-dom` 時版本要寫死，兩份一起更新，`tests/dependency-versions.test.mjs` 會檢查。
- 提交前跑 `npm run lint`、`npm test`、`npm run build`。

## 架構

- Next.js 16（App Router）、React 19、TypeScript、Tailwind CSS 4、NextAuth v5（Google）、Prisma 6＋MongoDB。路徑別名 `@/*` 指向 repo 根目錄。
- `app/(protected)/`：登入後的頁面（首頁、訪談、逐字稿、摘要）。`app/api/session/`：訪談 API。
- `lib/live-config.ts`：語音模型與設定，只在這裡改。`messages/system.ts`：訪談員的系統提示。
- `lib/session-access.ts`：檢查登入的人是不是這場訪談的主人。
- `messages/zh-TW.ts`、`messages/en.ts`：介面文字，新增文字時兩份都要加。
- 語音與轉錄用 Gemini；摘要用 OpenAI（`app/api/session/[id]/summary/route.ts`）。

## 不能做的事

- **每支讀寫訪談的 API 都要先呼叫 `denySessionAccess`**。不是本人和編號不存在都回 404，不透露訪談是否存在。`tests/session-access.test.mjs` 會檢查。
- **金鑰只在伺服器端讀**。瀏覽器只拿 `live-token` 發的短期通行碼（只能開一場、模型與設定固定）。頁面和元件不能讀 `*API_KEY`，也不要新增 `NEXT_PUBLIC_` 開頭的金鑰。
- 不要執行 `app/(protected)/scripts/reset-db.ts`：它會清空所有訪談與逐字稿。
- 訪談內容、錄音、逐字稿是個人資料：不進 git，不貼進文件、log 或截圖。測試只用虛構資料。
- `.env*` 不進 git。

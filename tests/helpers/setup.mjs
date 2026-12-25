// 讓 node:test 可以直接載入 route.ts：處理 "@/..." 路徑，並把登入、資料庫、AI 換成替身。
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const stubs = pathToFileURL(path.join(root, "tests/helpers/stubs.mjs")).href;
const stubbed = new Set(["@/lib/auth", "@/lib/prisma", "openai", "@google/genai"]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (stubbed.has(specifier)) return { url: stubs, shortCircuit: true };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) {
      const file = path.join(root, specifier.slice(2));
      const hit = [file, `${file}.ts`, `${file}.tsx`].find((f) => path.extname(f) && existsSync(f));
      if (hit) return nextResolve(pathToFileURL(hit).href, context);
    }
    return nextResolve(specifier, context);
  },
});

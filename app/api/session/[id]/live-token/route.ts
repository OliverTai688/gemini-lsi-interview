// app/api/session/[id]/live-token/route.ts
import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { denySessionAccess } from "@/lib/session-access";
import { LIVE_API_VERSION, LIVE_CONFIG, LIVE_MODEL } from "@/lib/live-config";

export const runtime = "nodejs";

// 語音訪談用的短期通行碼：只能開一場、模型和設定固定、30 分鐘後失效
export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: sessionId } = await context.params;

  const denied = await denySessionAccess(sessionId);
  if (denied) return denied;

  // 後面那個是舊名字，只在伺服器端讀；正式站設好 GOOGLE_API_KEY 後可以拿掉
  const apiKey =
    process.env.GOOGLE_API_KEY || process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
  if (!apiKey) {
    console.error("POST /live-token: GOOGLE_API_KEY is not set");
    return NextResponse.json({ error: "Voice unavailable" }, { status: 503 });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: LIVE_API_VERSION },
    });
    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(now + 60_000).toISOString(),
        expireTime: new Date(now + 30 * 60_000).toISOString(),
        liveConnectConstraints: { model: LIVE_MODEL, config: LIVE_CONFIG },
      },
    });
    if (!token.name) throw new Error("empty token");

    return NextResponse.json(
      { token: token.name },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("POST /live-token error:", err);
    return NextResponse.json({ error: "Voice unavailable" }, { status: 502 });
  }
}

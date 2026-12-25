//app/api/transcript/route.ts
import { prisma } from "@/lib/prisma";
import { denySessionAccess } from "@/lib/session-access";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { sessionId, speaker, text } = await req.json();

  if (!sessionId || !speaker || !text) {
    return NextResponse.json(
      { error: "Missing fields" },
      { status: 400 }
    );
  }

  const denied = await denySessionAccess(sessionId);
  if (denied) return denied;

  const turn = await prisma.turn.create({
    data: {
      sessionId,
      speaker,
      text,
    },
  });

  return NextResponse.json(turn);
}

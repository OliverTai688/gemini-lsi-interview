import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * 確認登入的人就是這場訪談的主人。
 * 可以用回傳 null；不行就回傳要直接送出的回應。
 * 不是本人和編號不存在都回 404，看不出編號是否存在。
 */
export async function denySessionAccess(
  sessionId: unknown
): Promise<NextResponse | null> {
  const login = await auth();
  const email = login?.user?.email;
  const user = email
    ? await prisma.user.findUnique({ where: { email }, select: { id: true } })
    : null;

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session =
    typeof sessionId === "string" && /^[0-9a-f]{24}$/i.test(sessionId)
      ? await prisma.session.findUnique({
          where: { id: sessionId },
          select: { userId: true },
        })
      : null;

  if (!session || session.userId !== user.id) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return null;
}

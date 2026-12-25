//api/session/[id]/route.ts
import { prisma } from "@/lib/prisma";
import { denySessionAccess } from "@/lib/session-access";
import { NextResponse } from "next/server";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params;

  const denied = await denySessionAccess(id);
  if (denied) return denied;

  const session = await prisma.session.findUnique({
    where: { id },
    include: {
      turns: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!session) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(session);
}

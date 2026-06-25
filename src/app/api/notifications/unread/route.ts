import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cacheGet, TTL } from "@/lib/redis";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ count: 0 });
  }

  const count = await cacheGet(
    `notif:unread:${session.user.id}`,
    TTL.UNREAD,
    () =>
      prisma.notification.count({
        where: { recipientId: session.user.id, isRead: false },
      })
  );

  return NextResponse.json({ count });
}

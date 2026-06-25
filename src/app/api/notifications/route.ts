import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cacheInvalidate } from "@/lib/redis";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cursor = req.nextUrl.searchParams.get("cursor");
  const limit = 30;

  const notifications = await prisma.notification.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where: { recipientId: session.user.id },
    orderBy: { createdAt: "desc" },
    include: {
      actor: {
        select: { id: true, username: true, displayName: true, avatarUrl: true },
      },
      clip: {
        select: {
          id: true,
          caption: true,
          tracks: {
            take: 1,
            orderBy: { displayOrder: "asc" },
            select: { title: true, artist: true, albumArtUrl: true },
          },
        },
      },
    },
  });

  let nextCursor: string | null = null;
  if (notifications.length > limit) {
    const last = notifications.pop()!;
    nextCursor = last.id;
  }

  return NextResponse.json({ notifications, nextCursor });
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { ids } = body as { ids?: string[] };

  if (ids && ids.length > 0) {
    await prisma.notification.updateMany({
      where: { id: { in: ids }, recipientId: session.user.id },
      data: { isRead: true },
    });
  } else {
    await prisma.notification.updateMany({
      where: { recipientId: session.user.id, isRead: false },
      data: { isRead: true },
    });
  }

  cacheInvalidate(`notif:unread:${session.user.id}`).catch(() => {});

  return NextResponse.json({ success: true });
}

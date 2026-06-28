import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { counterIncr, counterDecr, cacheInvalidateMany, cacheInvalidate } from "@/lib/redis";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clipId } = await params;

  try {
    await prisma.like.create({
      data: { userId: session.user.id, clipId },
    });

    const clip = await prisma.clip.findUnique({
      where: { id: clipId },
      select: { userId: true },
    });
    if (clip && clip.userId !== session.user.id) {
      prisma.notification.create({
        data: {
          recipientId: clip.userId,
          actorId: session.user.id,
          type: "LIKE",
          clipId,
        },
      }).then(() => {
        cacheInvalidate(`notif:unread:${clip.userId}`).catch(() => {});
      }).catch(() => {});
    }
  } catch (e: unknown) {
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      // Already liked — ignore duplicate
    } else {
      return NextResponse.json({ error: "Failed to like" }, { status: 500 });
    }
  }

  counterIncr(`stats:likes:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ liked: true });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clipId } = await params;

  await prisma.like.deleteMany({
    where: { userId: session.user.id, clipId },
  });

  counterDecr(`stats:likes:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ liked: false });
}

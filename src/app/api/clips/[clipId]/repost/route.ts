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

  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    select: { userId: true },
  });

  if (!clip) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }

  if (clip.userId === session.user.id) {
    return NextResponse.json({ error: "Cannot repost own clip" }, { status: 400 });
  }

  try {
    await prisma.repost.create({
      data: { userId: session.user.id, clipId },
    });

    prisma.notification.create({
      data: {
        recipientId: clip.userId,
        actorId: session.user.id,
        type: "REPOST",
        clipId,
      },
    }).then(() => {
      cacheInvalidate(`notif:unread:${clip.userId}`).catch(() => {});
    }).catch(() => {});
  } catch (e: unknown) {
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      // Already reposted — ignore duplicate
    } else {
      return NextResponse.json({ error: "Failed to repost" }, { status: 500 });
    }
  }

  counterIncr(`stats:reposts:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`,
    `feed:reposts:${session.user.id}:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ reposted: true });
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

  await prisma.repost.deleteMany({
    where: { userId: session.user.id, clipId },
  });

  counterDecr(`stats:reposts:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`,
    `feed:reposts:${session.user.id}:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ reposted: false });
}

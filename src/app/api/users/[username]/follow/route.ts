import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cacheInvalidate } from "@/lib/redis";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { username } = await params;

  const target = await prisma.user.findUnique({
    where: { username },
    select: { id: true },
  });

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (target.id === session.user.id) {
    return NextResponse.json({ error: "Cannot follow yourself" }, { status: 400 });
  }

  const existing = await prisma.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: session.user.id,
        followingId: target.id,
      },
    },
  });

  if (existing) {
    await Promise.all([
      prisma.follow.delete({ where: { id: existing.id } }),
      prisma.closeFriend.deleteMany({
        where: { ownerId: session.user.id, friendId: target.id },
      }),
    ]);
    return NextResponse.json({ following: false });
  }

  await prisma.follow.create({
    data: {
      followerId: session.user.id,
      followingId: target.id,
    },
  });

  prisma.notification.create({
    data: {
      recipientId: target.id,
      actorId: session.user.id,
      type: "FOLLOW",
    },
  }).then(() => {
    cacheInvalidate(`notif:unread:${target.id}`).catch(() => {});
  }).catch(() => {});

  return NextResponse.json({ following: true });
}

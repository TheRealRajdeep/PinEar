import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    return NextResponse.json({ error: "Cannot add yourself" }, { status: 400 });
  }

  const isFollowing = await prisma.follow.findUnique({
    where: {
      followerId_followingId: {
        followerId: session.user.id,
        followingId: target.id,
      },
    },
  });

  if (!isFollowing) {
    return NextResponse.json(
      { error: "Must follow user first" },
      { status: 400 }
    );
  }

  const existing = await prisma.closeFriend.findUnique({
    where: {
      ownerId_friendId: {
        ownerId: session.user.id,
        friendId: target.id,
      },
    },
  });

  if (existing) {
    await prisma.closeFriend.delete({ where: { id: existing.id } });
    return NextResponse.json({ closeFriend: false });
  }

  await prisma.closeFriend.create({
    data: {
      ownerId: session.user.id,
      friendId: target.id,
    },
  });

  return NextResponse.json({ closeFriend: true });
}

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  const session = await getServerSession(authOptions);
  const { username } = await params;

  const cursor = req.nextUrl.searchParams.get("cursor");
  const limit = 20;

  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const follows = await prisma.follow.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where: { followerId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      following: {
        select: { id: true, username: true, displayName: true, avatarUrl: true },
      },
    },
  });

  let nextCursor: string | null = null;
  if (follows.length > limit) {
    const last = follows.pop()!;
    nextCursor = last.id;
  }

  const userIds = follows.map((f) => f.following.id);
  let followingSet = new Set<string>();

  if (session?.user?.id && userIds.length > 0) {
    const myFollows = await prisma.follow.findMany({
      where: { followerId: session.user.id, followingId: { in: userIds } },
      select: { followingId: true },
    });
    followingSet = new Set(myFollows.map((f) => f.followingId));
  }

  const users = follows.map((f) => ({
    ...f.following,
    isFollowing: followingSet.has(f.following.id),
    isOwnProfile: f.following.id === session?.user?.id,
  }));

  return NextResponse.json({ users, nextCursor });
}

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const q = req.nextUrl.searchParams.get("q")?.trim() || "";
  const cursor = req.nextUrl.searchParams.get("cursor");
  const limit = 20;

  if (q.length < 1) {
    return NextResponse.json({ users: [], nextCursor: null });
  }

  const searchTerm = q.replace(/^@/, "");

  const users = await prisma.user.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where: {
      OR: [
        { username: { contains: searchTerm, mode: "insensitive" } },
        { displayName: { contains: searchTerm, mode: "insensitive" } },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      bio: true,
      _count: { select: { followers: true } },
    },
  });

  let nextCursor: string | null = null;
  if (users.length > limit) {
    const last = users.pop()!;
    nextCursor = last.id;
  }

  let followingSet = new Set<string>();
  if (session?.user?.id && users.length > 0) {
    const myFollows = await prisma.follow.findMany({
      where: {
        followerId: session.user.id,
        followingId: { in: users.map((u) => u.id) },
      },
      select: { followingId: true },
    });
    followingSet = new Set(myFollows.map((f) => f.followingId));
  }

  const data = users.map((u) => ({
    ...u,
    isFollowing: followingSet.has(u.id),
    isOwnProfile: u.id === session?.user?.id,
  }));

  return NextResponse.json({ users: data, nextCursor });
}

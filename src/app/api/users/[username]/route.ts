import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  const session = await getServerSession(authOptions);

  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      bio: true,
      isPrivate: true,
      createdAt: true,
      _count: {
        select: {
          followers: true,
          following: true,
          clips: true,
          reposts: true,
        },
      },
    },
  });

  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  let isFollowing = false;
  let isCloseFriend = false;

  if (session?.user?.id && session.user.id !== user.id) {
    const [follow, closeFriend] = await Promise.all([
      prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: session.user.id,
            followingId: user.id,
          },
        },
      }),
      prisma.closeFriend.findUnique({
        where: {
          ownerId_friendId: {
            ownerId: session.user.id,
            friendId: user.id,
          },
        },
      }),
    ]);
    isFollowing = !!follow;
    isCloseFriend = !!closeFriend;
  }

  return NextResponse.json({
    ...user,
    isFollowing,
    isCloseFriend,
    isOwnProfile: session?.user?.id === user.id,
  });
}

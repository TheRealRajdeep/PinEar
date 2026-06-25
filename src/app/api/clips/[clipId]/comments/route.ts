import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { counterIncr, cacheInvalidateMany, cacheInvalidate } from "@/lib/redis";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  const session = await getServerSession(authOptions);
  const { clipId } = await params;
  const cursor = req.nextUrl.searchParams.get("cursor");
  const limit = 20;

  const comments = await prisma.comment.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where: { clipId },
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: { id: true, username: true, displayName: true, avatarUrl: true },
      },
    },
  });

  let nextCursor: string | null = null;
  if (comments.length > limit) {
    const last = comments.pop()!;
    nextCursor = last.id;
  }

  const data = comments.map((c) => ({
    ...c,
    isOwn: c.userId === session?.user?.id,
  }));

  return NextResponse.json({ comments: data, nextCursor });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ clipId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { clipId } = await params;
  const body = await req.json();
  const content = (body.content as string)?.trim();

  if (!content || content.length > 500) {
    return NextResponse.json(
      { error: "Comment must be 1-500 characters" },
      { status: 400 }
    );
  }

  const clip = await prisma.clip.findUnique({
    where: { id: clipId },
    select: { id: true, userId: true },
  });

  if (!clip) {
    return NextResponse.json({ error: "Clip not found" }, { status: 404 });
  }

  const mentionMatches = content.match(/@(\w+)/g);
  const mentionedUsernames = mentionMatches
    ? [...new Set(mentionMatches.map((m) => m.slice(1).toLowerCase()))]
    : [];

  let mentionedUsers: { id: string; username: string }[] = [];
  if (mentionedUsernames.length > 0) {
    mentionedUsers = await prisma.user.findMany({
      where: { username: { in: mentionedUsernames, mode: "insensitive" } },
      select: { id: true, username: true },
    });
  }

  const comment = await prisma.comment.create({
    data: {
      userId: session.user.id,
      clipId,
      content,
      ...(mentionedUsers.length > 0
        ? {
            mentions: {
              create: mentionedUsers.map((u) => ({ mentionedUserId: u.id })),
            },
          }
        : {}),
    },
    include: {
      user: {
        select: { id: true, username: true, displayName: true, avatarUrl: true },
      },
    },
  });

  const mentionNotifications: {
    recipientId: string;
    actorId: string;
    type: "MENTION" | "COMMENT";
    clipId: string;
    commentId: string;
  }[] = mentionedUsers
    .filter((u) => u.id !== session.user.id)
    .map((u) => ({
      recipientId: u.id,
      actorId: session.user.id,
      type: "MENTION" as const,
      clipId,
      commentId: comment.id,
    }));

  const mentionedIds = new Set(mentionedUsers.map((u) => u.id));

  if (clip.userId !== session.user.id && !mentionedIds.has(clip.userId)) {
    mentionNotifications.push({
      recipientId: clip.userId,
      actorId: session.user.id,
      type: "COMMENT" as const,
      clipId,
      commentId: comment.id,
    });
  }

  if (mentionNotifications.length > 0) {
    await prisma.notification.createMany({ data: mentionNotifications });
    const recipientIds = [...new Set(mentionNotifications.map((n) => n.recipientId))];
    Promise.all(
      recipientIds.map((id) => cacheInvalidate(`notif:unread:${id}`))
    ).catch(() => {});
  }

  counterIncr(`stats:comments:${clipId}`).catch(() => {});
  cacheInvalidateMany(
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json({ ...comment, isOwn: true }, { status: 201 });
}

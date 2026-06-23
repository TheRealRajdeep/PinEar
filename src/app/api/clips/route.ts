import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createClipSchema } from "@/lib/validators";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;

  const cursor = req.nextUrl.searchParams.get("cursor");
  const authorId = req.nextUrl.searchParams.get("userId");
  const limit = 20;

  const clips = await prisma.clip.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    ...(authorId ? { where: { userId: authorId } } : {}),
    orderBy: { createdAt: "desc" },
    include: {
      user: {
        select: { id: true, username: true, displayName: true, avatarUrl: true },
      },
      tracks: { orderBy: { displayOrder: "asc" } },
      _count: { select: { likes: true, comments: true, reposts: true } },
    },
  });

  let nextCursor: string | null = null;
  if (clips.length > limit) {
    const last = clips.pop()!;
    nextCursor = last.id;
  }

  let likedIds = new Set<string>();
  if (userId && clips.length > 0) {
    const likes = await prisma.like.findMany({
      where: { userId, clipId: { in: clips.map((c) => c.id) } },
      select: { clipId: true },
    });
    likedIds = new Set(likes.map((l) => l.clipId));
  }

  const data = clips.map((clip) => ({
    ...clip,
    isLiked: likedIds.has(clip.id),
  }));

  return NextResponse.json({ clips: data, nextCursor });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = createClipSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0].message },
      { status: 400 }
    );
  }

  const { caption, isCloseFriendsOnly, tracks } = parsed.data;

  const clip = await prisma.clip.create({
    data: {
      userId: session.user.id,
      caption,
      isCloseFriendsOnly: isCloseFriendsOnly ?? false,
      tracks: {
        create: tracks.map((t, i) => ({
          platform: t.platform,
          externalId: t.externalId,
          title: t.title,
          artist: t.artist,
          albumName: t.albumName,
          albumArtUrl: t.albumArtUrl,
          previewUrl: t.previewUrl,
          sourceUrl: t.sourceUrl,
          durationMs: t.durationMs,
          startMs: t.startMs,
          endMs: t.endMs,
          displayOrder: i,
          waveformData: t.waveformBars ?? undefined,
        })),
      },
    },
    include: {
      tracks: true,
      user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
    },
  });

  return NextResponse.json(clip, { status: 201 });
}

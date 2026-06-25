import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createClipSchema } from "@/lib/validators";
import { cacheGet, cacheInvalidateMany, TTL } from "@/lib/redis";

const CLIP_INCLUDE = {
  user: {
    select: { id: true, username: true, displayName: true, avatarUrl: true },
  },
  tracks: { orderBy: { displayOrder: "asc" as const } },
  _count: { select: { likes: true, comments: true, reposts: true } },
} as const;

type ClipWithRelations = Awaited<
  ReturnType<typeof prisma.clip.findFirstOrThrow<{ include: typeof CLIP_INCLUDE }>>
>;

type RepostedBy = { username: string; displayName: string | null } | null;

type FeedResponse = {
  clips: (ClipWithRelations & {
    isLiked: boolean;
    isReposted: boolean;
    isFollowing: boolean;
    repostedBy: RepostedBy;
  })[];
  nextCursor: string | null;
};

async function batchFetchFlags(userId: string | undefined, clipIds: string[], clipAuthorIds: string[]) {
  if (!userId || clipIds.length === 0) {
    return {
      likedIds: new Set<string>(),
      repostedIds: new Set<string>(),
      followingIds: new Set<string>(),
    };
  }

  const [likes, reposts, follows] = await Promise.all([
    prisma.like.findMany({
      where: { userId, clipId: { in: clipIds } },
      select: { clipId: true },
    }),
    prisma.repost.findMany({
      where: { userId, clipId: { in: clipIds } },
      select: { clipId: true },
    }),
    prisma.follow.findMany({
      where: { followerId: userId, followingId: { in: clipAuthorIds } },
      select: { followingId: true },
    }),
  ]);

  return {
    likedIds: new Set(likes.map((l) => l.clipId)),
    repostedIds: new Set(reposts.map((r) => r.clipId)),
    followingIds: new Set(follows.map((f) => f.followingId)),
  };
}

function buildVisibilityFilter(userId: string) {
  return [
    {
      OR: [
        { isCloseFriendsOnly: false },
        { userId },
        {
          isCloseFriendsOnly: true,
          user: { closeFriendOf: { some: { friendId: userId } } },
        },
      ],
    },
    { NOT: { exclusions: { some: { userId } } } },
  ];
}

function formatClips(
  clips: ClipWithRelations[],
  flags: Awaited<ReturnType<typeof batchFetchFlags>>,
  repostedByMap?: Map<string, RepostedBy>
): FeedResponse["clips"] {
  return clips.map((clip) => ({
    ...clip,
    isLiked: flags.likedIds.has(clip.id),
    isReposted: flags.repostedIds.has(clip.id),
    isFollowing: flags.followingIds.has(clip.user.id),
    repostedBy: repostedByMap?.get(clip.id) ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Feed fetchers — extracted so first-page calls can be wrapped in cacheGet
// ---------------------------------------------------------------------------

async function fetchProfileReposts(
  authorId: string,
  userId: string | undefined,
  cursor: string | null,
  limit: number
): Promise<FeedResponse> {
  const cursorDate = cursor ? new Date(cursor) : undefined;
  const visFilter = userId ? buildVisibilityFilter(userId) : [{ isCloseFriendsOnly: false }];

  const reposts = await prisma.repost.findMany({
    take: limit + 1,
    where: {
      userId: authorId,
      ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
      clip: { AND: visFilter },
    },
    orderBy: { createdAt: "desc" },
    include: { clip: { include: CLIP_INCLUDE } },
  });

  let nextCursor: string | null = null;
  if (reposts.length > limit) {
    const last = reposts.pop()!;
    nextCursor = last.createdAt.toISOString();
  }

  const clips = reposts.map((r) => r.clip);
  const clipIds = clips.map((c) => c.id);
  const authorIds = [...new Set(clips.map((c) => c.user.id))];
  const flags = await batchFetchFlags(userId, clipIds, authorIds);

  return { clips: formatClips(clips, flags), nextCursor };
}

async function fetchFollowingFeed(
  userId: string,
  cursor: string | null,
  limit: number
): Promise<FeedResponse> {
  const cursorDate = cursor ? new Date(cursor) : undefined;

  const followEntries = await prisma.follow.findMany({
    where: { followerId: userId },
    select: { followingId: true },
  });
  const followingUserIds = followEntries.map((f) => f.followingId);

  if (followingUserIds.length === 0) {
    return { clips: [], nextCursor: null };
  }

  const allUserIds = [...followingUserIds, userId];
  const visFilter = buildVisibilityFilter(userId);

  const [regularClips, repostEntries] = await Promise.all([
    prisma.clip.findMany({
      where: {
        userId: { in: allUserIds },
        ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
        AND: visFilter,
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      include: CLIP_INCLUDE,
    }),
    prisma.repost.findMany({
      where: {
        userId: { in: followingUserIds },
        ...(cursorDate ? { createdAt: { lt: cursorDate } } : {}),
        clip: {
          userId: { notIn: allUserIds },
          AND: visFilter,
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit + 1,
      include: {
        user: { select: { username: true, displayName: true } },
        clip: { include: CLIP_INCLUDE },
      },
    }),
  ]);

  type FeedItem = {
    clip: ClipWithRelations;
    sortTime: Date;
    repostedBy: RepostedBy;
  };

  const items: FeedItem[] = [
    ...regularClips.map((c) => ({
      clip: c,
      sortTime: c.createdAt,
      repostedBy: null as RepostedBy,
    })),
    ...repostEntries.map((r) => ({
      clip: r.clip as ClipWithRelations,
      sortTime: r.createdAt,
      repostedBy: { username: r.user.username, displayName: r.user.displayName },
    })),
  ];

  const deduped = new Map<string, FeedItem>();
  for (const item of items) {
    const existing = deduped.get(item.clip.id);
    if (!existing || item.sortTime > existing.sortTime) {
      deduped.set(item.clip.id, item);
    }
  }

  const sorted = [...deduped.values()].sort(
    (a, b) => b.sortTime.getTime() - a.sortTime.getTime()
  );

  let nextCursor: string | null = null;
  if (sorted.length > limit) {
    sorted.splice(limit);
    nextCursor = sorted[sorted.length - 1].sortTime.toISOString();
  }

  const clipIds = sorted.map((s) => s.clip.id);
  const authorIds = [...new Set(sorted.map((s) => s.clip.user.id))];
  const flags = await batchFetchFlags(userId, clipIds, authorIds);

  const repostedByMap = new Map<string, RepostedBy>();
  for (const item of sorted) {
    if (item.repostedBy) repostedByMap.set(item.clip.id, item.repostedBy);
  }

  return {
    clips: formatClips(sorted.map((s) => s.clip), flags, repostedByMap),
    nextCursor,
  };
}

async function fetchDiscoverOrProfileFeed(
  userId: string | undefined,
  authorId: string | null,
  cursor: string | null,
  limit: number
): Promise<FeedResponse> {
  const visibilityFilter: Record<string, unknown>[] = [];

  if (userId) {
    visibilityFilter.push(...buildVisibilityFilter(userId));
    if (!authorId) {
      visibilityFilter.push({ NOT: { userId } });
    }
  } else {
    visibilityFilter.push({ isCloseFriendsOnly: false });
  }

  const where = {
    ...(authorId ? { userId: authorId } : {}),
    AND: visibilityFilter,
  };

  const clips = await prisma.clip.findMany({
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where,
    orderBy: { createdAt: "desc" },
    include: CLIP_INCLUDE,
  });

  let nextCursor: string | null = null;
  if (clips.length > limit) {
    const last = clips.pop()!;
    nextCursor = last.id;
  }

  const clipIds = clips.map((c) => c.id);
  const authorIds = [...new Set(clips.map((c) => c.user.id))];
  const flags = await batchFetchFlags(userId, clipIds, authorIds);

  return { clips: formatClips(clips, flags), nextCursor };
}

// ---------------------------------------------------------------------------
// GET handler
// ---------------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;

  const cursor = req.nextUrl.searchParams.get("cursor");
  const authorId = req.nextUrl.searchParams.get("userId");
  const filter = req.nextUrl.searchParams.get("filter");
  const type = req.nextUrl.searchParams.get("type");
  const limit = 20;

  // Profile reposts tab
  if (type === "reposts" && authorId) {
    const fetcher = () => fetchProfileReposts(authorId, userId, cursor, limit);

    if (!cursor) {
      const key = `feed:reposts:${authorId}:${userId || "anon"}`;
      return NextResponse.json(await cacheGet(key, TTL.FEED, fetcher));
    }
    return NextResponse.json(await fetcher());
  }

  // Following feed
  if (filter === "following" && userId) {
    const fetcher = () => fetchFollowingFeed(userId, cursor, limit);

    if (!cursor) {
      const key = `feed:following:${userId}`;
      return NextResponse.json(await cacheGet(key, TTL.FEED, fetcher));
    }
    return NextResponse.json(await fetcher());
  }

  // Discover / Profile feed
  const fetcher = () => fetchDiscoverOrProfileFeed(userId, authorId, cursor, limit);

  if (!cursor) {
    const mode = authorId ? `profile:${authorId}` : "discover";
    const key = `feed:${mode}:${userId || "anon"}`;
    return NextResponse.json(await cacheGet(key, TTL.FEED, fetcher));
  }
  return NextResponse.json(await fetcher());
}

// ---------------------------------------------------------------------------
// POST handler (create clip)
// ---------------------------------------------------------------------------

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

  const { caption, isCloseFriendsOnly, excludedUsernames, tracks } = parsed.data;

  let excludedUserIds: string[] = [];
  if (excludedUsernames.length > 0) {
    const users = await prisma.user.findMany({
      where: { username: { in: excludedUsernames } },
      select: { id: true },
    });
    excludedUserIds = users.map((u) => u.id);
  }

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
      ...(excludedUserIds.length > 0
        ? {
            exclusions: {
              create: excludedUserIds.map((id) => ({ userId: id })),
            },
          }
        : {}),
    },
    include: {
      tracks: true,
      user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
    },
  });

  // Invalidate creator's feed caches so the new clip appears immediately
  cacheInvalidateMany(
    `feed:profile:${session.user.id}:${session.user.id}`,
    `feed:discover:${session.user.id}`,
    `feed:following:${session.user.id}`
  ).catch(() => {});

  return NextResponse.json(clip, { status: 201 });
}

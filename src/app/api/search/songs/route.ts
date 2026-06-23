import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { searchAllPlatforms } from "@/server/music";
import { cacheGet, TTL } from "@/lib/redis";

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get("q");
  if (!q || q.trim().length < 2) {
    return NextResponse.json(
      { error: "Query must be at least 2 characters" },
      { status: 400 }
    );
  }

  const query = q.trim();
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit")) || 10, 30);
  const offset = Math.max(Number(req.nextUrl.searchParams.get("offset")) || 0, 0);

  // Cache key includes query + pagination so each page is cached independently
  const cacheKey = `search:${query.toLowerCase()}:${limit}:${offset}`;

  const results = await cacheGet(
    cacheKey,
    TTL.SEARCH_RESULTS,
    () => searchAllPlatforms(query, limit, offset)
  );

  return NextResponse.json({ results, hasMore: results.length >= limit });
}

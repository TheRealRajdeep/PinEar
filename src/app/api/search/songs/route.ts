import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { searchAllPlatforms } from "@/server/music";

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

  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit")) || 10, 30);
  const offset = Math.max(Number(req.nextUrl.searchParams.get("offset")) || 0, 0);

  const results = await searchAllPlatforms(q.trim(), limit, offset);

  return NextResponse.json({ results, hasMore: results.length >= limit });
}

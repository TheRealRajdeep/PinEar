import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getStreamUrl, type PlatformName } from "@/server/music";

const VALID_PLATFORMS: PlatformName[] = ["SOUNDCLOUD", "YOUTUBE_MUSIC"];

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const platform = req.nextUrl.searchParams.get("platform") as PlatformName;
  const id = req.nextUrl.searchParams.get("id");
  const proxy = req.nextUrl.searchParams.get("proxy") === "1";

  if (!platform || !VALID_PLATFORMS.includes(platform) || !id) {
    return NextResponse.json({ error: "Missing platform or id" }, { status: 400 });
  }

  const stream = await getStreamUrl(platform, id);
  if (!stream) {
    return NextResponse.json({ error: "No stream available" }, { status: 404 });
  }

  // For YouTube: proxy the audio bytes through our server to bypass CORS
  if (proxy || platform === "YOUTUBE_MUSIC") {
    const audioRes = await fetch(stream.url, {
      headers: { Range: req.headers.get("range") || "bytes=0-" },
    });

    if (!audioRes.ok && audioRes.status !== 206) {
      return NextResponse.json({ error: "Stream fetch failed" }, { status: 502 });
    }

    const headers = new Headers();
    headers.set("Content-Type", audioRes.headers.get("Content-Type") || "audio/mp4");
    headers.set("Accept-Ranges", "bytes");
    if (audioRes.headers.get("Content-Length")) {
      headers.set("Content-Length", audioRes.headers.get("Content-Length")!);
    }
    if (audioRes.headers.get("Content-Range")) {
      headers.set("Content-Range", audioRes.headers.get("Content-Range")!);
    }
    headers.set("Cache-Control", "public, max-age=3600");

    return new NextResponse(audioRes.body, {
      status: audioRes.status,
      headers,
    });
  }

  return NextResponse.json(stream);
}

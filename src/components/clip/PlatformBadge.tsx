"use client";

import type { PlatformName } from "@/server/music/types";

const PLATFORM_CONFIG: Record<
  PlatformName,
  { label: string; color: string; bg: string }
> = {
  SOUNDCLOUD: {
    label: "SoundCloud",
    color: "#FF5500",
    bg: "rgba(255,85,0,0.12)",
  },
  YOUTUBE_MUSIC: {
    label: "YouTube",
    color: "#FF0000",
    bg: "rgba(255,0,0,0.12)",
  },
};

export function PlatformBadge({ platform }: { platform: PlatformName }) {
  const config = PLATFORM_CONFIG[platform];
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase"
      style={{ color: config.color, background: config.bg }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: config.color }}
      />
      {config.label}
    </span>
  );
}

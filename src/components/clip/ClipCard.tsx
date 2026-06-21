"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  FavouriteIcon,
  Comment01Icon,
  RepeatIcon,
  MusicNote01Icon,
} from "@hugeicons/core-free-icons";
import { PlatformBadge } from "./PlatformBadge";
import { WaveformPlayer } from "./WaveformPlayer";
import { timeAgo, formatDuration } from "@/lib/format";
import { useHaptics } from "@/hooks/useHaptics";
import { useImageColors } from "@/hooks/useImageColors";
import type { PlatformName } from "@/server/music/types";

interface ClipTrack {
  id: string;
  platform: PlatformName;
  externalId: string;
  title: string;
  artist: string;
  albumArtUrl: string | null;
  previewUrl: string | null;
  durationMs: number;
  startMs: number;
  endMs: number;
  displayOrder: number;
  waveformData: number[] | null;
}

interface ClipUser {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface ClipData {
  id: string;
  caption: string | null;
  isCloseFriendsOnly: boolean;
  createdAt: string;
  user: ClipUser;
  tracks: ClipTrack[];
  _count: { likes: number; comments: number; reposts: number };
  isLiked: boolean;
}

export function ClipCard({ clip }: { clip: ClipData }) {
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);
  const [liked, setLiked] = useState(clip.isLiked);
  const [likeCount, setLikeCount] = useState(clip._count.likes);
  const { tap, success } = useHaptics();
  const colors = useImageColors(clip.user.avatarUrl, clip.user.username);

  const track = clip.tracks[activeTrackIdx];
  if (!track) return null;

  const handleLike = async () => {
    tap();
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikeCount((c) => c + (wasLiked ? -1 : 1));
    if (!wasLiked) success();

    try {
      await fetch(`/api/clips/${clip.id}/like`, {
        method: wasLiked ? "DELETE" : "POST",
      });
    } catch {
      setLiked(wasLiked);
      setLikeCount((c) => c + (wasLiked ? 1 : -1));
    }
  };

  return (
    <motion.article
      className="border border-border rounded-2xl overflow-hidden"
      style={{
        background: colors
          ? `linear-gradient(135deg, rgba(${colors.primary.join(",")},0.08), rgba(${colors.secondary.join(",")},0.08) 60%, var(--color-surface))`
          : "var(--color-surface)",
      }}
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* User header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <div className="w-9 h-9 rounded-full bg-surface-hover overflow-hidden flex-shrink-0 border border-border">
          {clip.user.avatarUrl ? (
            <img
              src={clip.user.avatarUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-accent/10 flex items-center justify-center">
              <span className="text-xs font-bold text-accent">
                {(clip.user.displayName || clip.user.username)[0].toUpperCase()}
              </span>
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">
            {clip.user.displayName || clip.user.username}
          </p>
          <p className="text-[11px] text-muted">
            @{clip.user.username} · {timeAgo(clip.createdAt)}
          </p>
        </div>
      </div>

      {/* Caption */}
      {clip.caption && (
        <div className="px-4 pb-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{clip.caption}</p>
        </div>
      )}

      {/* Track card */}
      <div className="mx-4 mb-3 rounded-xl bg-background border border-border overflow-hidden">
        {/* Album art + track info */}
        <div className="flex items-center gap-3 p-3">
          <div className="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 bg-surface-hover">
            {track.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt=""
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <HugeiconsIcon icon={MusicNote01Icon} size={24} className="text-muted" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate">{track.title}</p>
            <p className="text-xs text-muted truncate">{track.artist}</p>
            <div className="flex items-center gap-2 mt-1">
              <PlatformBadge platform={track.platform} />
              <span className="text-[10px] text-muted font-mono">
                {formatDuration(track.startMs)} – {formatDuration(track.endMs)}
              </span>
            </div>
          </div>
        </div>

        {/* Platform tabs (when multiple tracks) */}
        {clip.tracks.length > 1 && (
          <div className="flex gap-1 px-3 pb-2">
            {clip.tracks.map((t, i) => (
              <button
                key={t.id}
                onClick={() => {
                  tap();
                  setActiveTrackIdx(i);
                }}
                className={`relative px-3 py-1 rounded-full text-[10px] font-semibold transition-all cursor-pointer ${i === activeTrackIdx
                    ? "text-white"
                    : "text-muted hover:text-foreground bg-surface-hover"
                  }`}
              >
                {i === activeTrackIdx && (
                  <motion.div
                    className="absolute inset-0 rounded-full bg-accent"
                    layoutId={`platform-tab-${clip.id}`}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                )}
                <span className="relative z-10">
                  {t.platform === "SOUNDCLOUD" ? "SoundCloud" : "YouTube"}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Waveform player */}
        <div className="px-3 pb-3">
          <WaveformPlayer
            key={`${track.platform}-${track.externalId}`}
            platform={track.platform}
            externalId={track.externalId}
            startMs={track.startMs}
            endMs={track.endMs}
            waveformData={track.waveformData}
          />
        </div>
      </div>

      {/* Action bar */}
      <div className="flex items-center gap-1 px-4 pb-3">
        <button
          onClick={handleLike}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group"
        >
          <HugeiconsIcon
            icon={FavouriteIcon}
            size={18}
            className={liked ? "text-red-500" : "text-muted group-hover:text-foreground"}
            fill={liked ? "currentColor" : "none"}
          />
          {likeCount > 0 && (
            <span className={`text-xs ${liked ? "text-red-500" : "text-muted"}`}>
              {likeCount}
            </span>
          )}
        </button>

        <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group">
          <HugeiconsIcon
            icon={Comment01Icon}
            size={18}
            className="text-muted group-hover:text-foreground"
          />
          {clip._count.comments > 0 && (
            <span className="text-xs text-muted">{clip._count.comments}</span>
          )}
        </button>

        <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group">
          <HugeiconsIcon
            icon={RepeatIcon}
            size={18}
            className="text-muted group-hover:text-foreground"
          />
          {clip._count.reposts > 0 && (
            <span className="text-xs text-muted">{clip._count.reposts}</span>
          )}
        </button>
      </div>
    </motion.article>
  );
}

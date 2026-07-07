"use client";

import { useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  FavouriteIcon,
  Comment01Icon,
  RepeatIcon,
  MusicNote01Icon,
  UserAdd01Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { PlatformBadge } from "./PlatformBadge";
import { WaveformPlayer } from "./WaveformPlayer";
import { CommentSheet } from "./CommentSheet";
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
  sourceUrl: string | null;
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
  isReposted: boolean;
  isFollowing: boolean;
  repostedBy: { username: string; displayName: string | null } | null;
}

function getSourceUrl(track: ClipTrack) {
  if (track.sourceUrl) return track.sourceUrl;
  if (track.platform === "YOUTUBE_MUSIC") {
    return `https://music.youtube.com/watch?v=${track.externalId}`;
  }
  return `https://soundcloud.com/search?q=${encodeURIComponent(`${track.title} ${track.artist}`)}`;
}


export function ClipCard({ clip }: { clip: ClipData }) {
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [liked, setLiked] = useState(clip.isLiked);
  const [likeCount, setLikeCount] = useState(clip._count.likes);
  const [reposted, setReposted] = useState(clip.isReposted);
  const [repostCount, setRepostCount] = useState(clip._count.reposts);
  const [commentCount, setCommentCount] = useState(clip._count.comments);
  const [showComments, setShowComments] = useState(false);
  const [following, setFollowing] = useState(clip.isFollowing);
  const [followLoading, setFollowLoading] = useState(false);
  const { tap, success } = useHaptics();

  const handleTrackScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx >= 0 && idx < clip.tracks.length) {
      setActiveTrackIdx(idx);
    }
  }, [clip.tracks.length]);

  const scrollToTrack = useCallback((idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: "smooth" });
    tap();
  }, [tap]);
  const colors = useImageColors(clip.user.avatarUrl, clip.user.username);
  const { data: session } = useSession();
  const isOwnClip = session?.user?.id === clip.user.id;

  const handleFollow = async () => {
    tap();
    setFollowLoading(true);
    try {
      const res = await fetch(`/api/users/${clip.user.username}/follow`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        setFollowing(data.following);
        if (data.following) success();
      }
    } finally {
      setFollowLoading(false);
    }
  };

  if (clip.tracks.length === 0) return null;

  const handleLike = async () => {
    tap();
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikeCount((c) => c + (wasLiked ? -1 : 1));
    if (!wasLiked) success();

    try {
      const res = await fetch(`/api/clips/${clip.id}/like`, {
        method: wasLiked ? "DELETE" : "POST",
      });
      if (!res.ok) throw new Error();
    } catch {
      setLiked(wasLiked);
      setLikeCount((c) => c + (wasLiked ? 1 : -1));
    }
  };

  const handleRepost = async () => {
    if (isOwnClip) return;
    tap();
    const wasReposted = reposted;
    setReposted(!wasReposted);
    setRepostCount((c) => c + (wasReposted ? -1 : 1));
    if (!wasReposted) success();

    try {
      const res = await fetch(`/api/clips/${clip.id}/repost`, {
        method: wasReposted ? "DELETE" : "POST",
      });
      if (!res.ok) throw new Error();
    } catch {
      setReposted(wasReposted);
      setRepostCount((c) => c + (wasReposted ? 1 : -1));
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
      {/* Reposted by attribution */}
      {clip.repostedBy && (
        <div className="flex items-center gap-1.5 px-4 pt-3 pb-0">
          <HugeiconsIcon icon={RepeatIcon} size={14} className="text-muted" />
          <Link
            href={`/profile/${clip.repostedBy.username}`}
            className="text-xs text-muted hover:underline"
          >
            {clip.repostedBy.displayName || clip.repostedBy.username} reposted
          </Link>
        </div>
      )}

      {/* User header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <Link href={`/profile/${clip.user.username}`} className="w-9 h-9 rounded-full bg-surface-hover overflow-hidden flex-shrink-0 border border-border">
          {clip.user.avatarUrl ? (
            <img
              src={clip.user.avatarUrl}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-accent/10 flex items-center justify-center">
              <span className="text-xs font-bold text-accent">
                {(clip.user.displayName || clip.user.username)[0].toUpperCase()}
              </span>
            </div>
          )}
        </Link>
        <Link href={`/profile/${clip.user.username}`} className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">
            {clip.user.displayName || clip.user.username}
          </p>
          <p className="text-[11px] text-muted">
            @{clip.user.username} · {timeAgo(clip.createdAt)}
          </p>
        </Link>
        {!isOwnClip && (
          <button
            onClick={handleFollow}
            disabled={followLoading}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all active:scale-[0.96] cursor-pointer ${
              following
                ? "bg-surface border border-border text-muted hover:bg-surface-hover"
                : "bg-accent text-white hover:bg-accent-hover"
            }`}
          >
            <HugeiconsIcon
              icon={following ? Tick02Icon : UserAdd01Icon}
              size={14}
            />
            {following ? "Following" : "Follow"}
          </button>
        )}
      </div>

      {/* Caption */}
      {clip.caption && (
        <div className="px-4 pb-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{clip.caption}</p>
        </div>
      )}

      {/* Track carousel */}
      <div className="mx-4 mb-3 rounded-xl bg-background border border-border overflow-hidden">
        <div
          ref={scrollRef}
          className="flex overflow-x-auto snap-x snap-mandatory scrollbar-hide"
          onScroll={handleTrackScroll}
        >
          {clip.tracks.map((t) => (
            <div key={t.id} className="w-full flex-shrink-0 snap-start">
              <div className="relative">
                <a
                  href={getSourceUrl(t)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute top-2.5 right-2.5 z-10 opacity-70 hover:opacity-100 transition-opacity"
                >
                  <img
                    src={t.platform === "YOUTUBE_MUSIC" ? "/icons/youtube.png" : "/icons/soundcloud.png"}
                    alt={t.platform === "YOUTUBE_MUSIC" ? "YouTube Music" : "SoundCloud"}
                    className="w-7 h-7 object-contain rounded-md"
                  />
                </a>

                <div className="flex items-center gap-3 p-3 pr-12">
                  <div className="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0 bg-surface-hover">
                    {t.albumArtUrl ? (
                      <img
                        src={t.albumArtUrl}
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
                    <p className="text-sm font-semibold truncate">{t.title}</p>
                    <p className="text-xs text-muted truncate">{t.artist}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <PlatformBadge platform={t.platform} />
                      <span className="text-[10px] text-muted font-mono">
                        {formatDuration(t.startMs)} – {formatDuration(t.endMs)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="px-3 pb-3">
                <WaveformPlayer
                  platform={t.platform}
                  externalId={t.externalId}
                  startMs={t.startMs}
                  endMs={t.endMs}
                  waveformData={t.waveformData}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Track indicators */}
      {clip.tracks.length > 1 && (
        <div className="flex justify-center gap-1.5 mx-4 mb-3 -mt-1">
          {clip.tracks.map((_, i) => (
            <button
              key={i}
              onClick={() => scrollToTrack(i)}
              className={`rounded-full transition-all duration-300 cursor-pointer ${
                i === activeTrackIdx
                  ? "w-5 h-1.5 bg-accent"
                  : "w-1.5 h-1.5 bg-muted/30 hover:bg-muted/50"
              }`}
            />
          ))}
        </div>
      )}

      {/* Action bar */}
      <div className="flex items-center gap-1 px-4 pb-3">
        <button
          onClick={handleLike}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group"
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

        <button
          onClick={() => {
            tap();
            setShowComments(true);
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group"
        >
          <HugeiconsIcon
            icon={Comment01Icon}
            size={18}
            className="text-muted group-hover:text-foreground"
          />
          {commentCount > 0 && (
            <span className="text-xs text-muted">{commentCount}</span>
          )}
        </button>

        <button
          onClick={handleRepost}
          disabled={isOwnClip}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer group disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <HugeiconsIcon
            icon={RepeatIcon}
            size={18}
            className={reposted ? "text-emerald-500" : "text-muted group-hover:text-foreground"}
          />
          {repostCount > 0 && (
            <span className={`text-xs ${reposted ? "text-emerald-500" : "text-muted"}`}>
              {repostCount}
            </span>
          )}
        </button>
      </div>

      <AnimatePresence>
        {showComments && (
          <CommentSheet
            clipId={clip.id}
            clipOwnerId={clip.user.id}
            currentUserId={session?.user?.id}
            onClose={() => setShowComments(false)}
            onCountChange={(delta) => setCommentCount((c) => c + delta)}
          />
        )}
      </AnimatePresence>
    </motion.article>
  );
}

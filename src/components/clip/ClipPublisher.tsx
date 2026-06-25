"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { motion, AnimatePresence } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  PlusSignCircleIcon,
  Delete01Icon,
  Loading03Icon,
  SentIcon,
  UserRemove01Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import { useDebounce } from "@/hooks/useDebounce";
import { PlatformBadge } from "./PlatformBadge";
import { formatDuration } from "@/lib/format";
import { useHaptics } from "@/hooks/useHaptics";
import type { UnifiedSearchResult } from "@/server/music/types";

interface SelectedTrack extends UnifiedSearchResult {
  startMs: number;
  endMs: number;
  waveformBars?: number[];
}

interface ClipPublisherProps {
  tracks: SelectedTrack[];
  onAddAnother: () => void;
  onRemoveTrack: (index: number) => void;
  onBack: () => void;
}

export function ClipPublisher({
  tracks,
  onAddAnother,
  onRemoveTrack,
  onBack,
}: ClipPublisherProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const [caption, setCaption] = useState("");
  const [isCloseFriends, setIsCloseFriends] = useState(false);
  const [excludedUsers, setExcludedUsers] = useState<string[]>([]);
  const [excludeQuery, setExcludeQuery] = useState("");
  const [showExcludeSearch, setShowExcludeSearch] = useState(false);
  const debouncedExcludeQuery = useDebounce(excludeQuery, 300);
  const excludeInputRef = useRef<HTMLInputElement>(null);
  const { tap, success, error: hapticError } = useHaptics();

  const cleanExcludeQuery = debouncedExcludeQuery.replace(/^@/, "");
  const myUsername = (session?.user as { username?: string } | undefined)?.username;

  const { data: followerResults } = useQuery<{ users: { id: string; username: string; displayName: string | null; avatarUrl: string | null }[] }>({
    queryKey: ["exclude-search", cleanExcludeQuery],
    queryFn: async () => {
      const res = await fetch(`/api/users/${myUsername}/followers?q=${encodeURIComponent(cleanExcludeQuery)}`);
      if (!res.ok) return { users: [] };
      return res.json();
    },
    enabled: cleanExcludeQuery.length >= 1 && !!myUsername,
  });

  const filteredSuggestions = (followerResults?.users || []).filter(
    (u) => !excludedUsers.includes(u.username)
  );

  const publishClip = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: caption.trim() || undefined,
          isCloseFriendsOnly: isCloseFriends,
          excludedUsernames: excludedUsers,
          tracks: tracks.map((t, i) => ({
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
            waveformBars: t.waveformBars,
          })),
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create clip");
      }
      return res.json();
    },
    onSuccess: () => {
      success();
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      router.push("/feed");
    },
    onError: () => {
      hapticError();
    },
  });

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={onBack}
          className="p-2 rounded-xl hover:bg-surface-hover transition-colors cursor-pointer"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} />
        </button>
        <h1 className="text-xl font-bold">Share your clip</h1>
      </div>

      {/* Selected tracks */}
      <motion.div
        className="space-y-2 mb-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <p className="text-xs text-muted uppercase tracking-wider mb-2">
          Tracks ({tracks.length})
        </p>
        {tracks.map((track, i) => (
          <motion.div
            key={`${track.platform}-${track.externalId}`}
            className="flex items-center gap-3 p-3 bg-surface border border-border rounded-2xl"
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <div className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0 bg-surface-hover">
              {track.albumArtUrl ? (
                <img
                  src={track.albumArtUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-accent/10" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{track.title}</p>
              <div className="flex items-center gap-2 mt-0.5">
                <PlatformBadge platform={track.platform} />
                <span className="text-[10px] text-muted font-mono">
                  {formatDuration(track.startMs)} – {formatDuration(track.endMs)}
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                tap();
                onRemoveTrack(i);
              }}
              className="p-1.5 rounded-lg hover:bg-danger/10 transition-colors cursor-pointer"
            >
              <HugeiconsIcon icon={Delete01Icon} size={16} className="text-danger" />
            </button>
          </motion.div>
        ))}

        {/* Add another platform version */}
        <button
          onClick={() => {
            tap();
            onAddAnother();
          }}
          className="w-full flex items-center justify-center gap-2 p-3 border border-dashed border-border
            rounded-2xl text-sm text-muted hover:border-accent/30 hover:text-accent transition-all cursor-pointer"
        >
          <HugeiconsIcon icon={PlusSignCircleIcon} size={18} />
          Add from another platform
        </button>
      </motion.div>

      {/* Caption */}
      <motion.div
        className="mb-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Say something about this song..."
          rows={3}
          className="w-full bg-surface border border-border rounded-2xl px-4 py-3 text-sm
            outline-none focus:border-accent/50 transition-colors resize-none placeholder:text-muted/50"
          maxLength={500}
        />
        <p className="text-xs text-muted text-right mt-1">
          {caption.length}/500
        </p>
      </motion.div>

      {/* Close friends toggle */}
      <motion.div
        className="flex items-center justify-between p-4 bg-surface border border-border rounded-2xl mb-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
      >
        <div>
          <p className="text-sm font-medium">Close friends only</p>
          <p className="text-xs text-muted">Only your close friends list</p>
        </div>
        <button
          onClick={() => {
            tap();
            setIsCloseFriends((v) => !v);
          }}
          className={`w-11 h-6 rounded-full transition-colors cursor-pointer ${
            isCloseFriends ? "bg-accent" : "bg-border"
          }`}
        >
          <motion.div
            className="w-5 h-5 bg-white rounded-full shadow-sm"
            animate={{ x: isCloseFriends ? 22 : 2 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
          />
        </button>
      </motion.div>

      {/* Exclude users */}
      <motion.div
        className="mb-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <button
          type="button"
          onClick={() => {
            tap();
            setShowExcludeSearch((v) => !v);
            if (!showExcludeSearch) {
              setTimeout(() => excludeInputRef.current?.focus(), 100);
            }
          }}
          className="flex items-center gap-2 text-sm text-muted hover:text-foreground transition-colors cursor-pointer"
        >
          <HugeiconsIcon icon={UserRemove01Icon} size={16} />
          <span>Hide from specific people</span>
          {excludedUsers.length > 0 && (
            <span className="text-xs bg-accent/20 text-accent px-1.5 py-0.5 rounded-full">
              {excludedUsers.length}
            </span>
          )}
        </button>

        <AnimatePresence>
          {showExcludeSearch && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1, overflow: "visible" }}
              exit={{ height: 0, opacity: 0, overflow: "hidden" }}
              style={{ overflow: "hidden" }}
            >
              <div className="mt-3 space-y-2">
                {excludedUsers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {excludedUsers.map((username) => (
                      <motion.button
                        key={username}
                        onClick={() => {
                          tap();
                          setExcludedUsers((prev) => prev.filter((u) => u !== username));
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 bg-danger/10 border border-danger/20
                          text-danger text-xs rounded-full hover:bg-danger/20 transition-colors cursor-pointer"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.8, opacity: 0 }}
                      >
                        @{username}
                        <HugeiconsIcon icon={Cancel01Icon} size={12} />
                      </motion.button>
                    ))}
                  </div>
                )}

                <div className="relative">
                  <input
                    ref={excludeInputRef}
                    value={excludeQuery}
                    onChange={(e) => setExcludeQuery(e.target.value)}
                    placeholder="Search followers to exclude..."
                    className="w-full bg-surface border border-border rounded-xl px-3 py-2 text-sm
                      outline-none focus:border-accent/50 transition-colors placeholder:text-muted/50"
                  />

                  <AnimatePresence>
                    {filteredSuggestions.length > 0 && cleanExcludeQuery.length >= 1 && (
                      <motion.div
                        className="absolute top-full left-0 right-0 mt-1 bg-surface border border-border
                          rounded-xl overflow-hidden z-10 shadow-lg shadow-black/30"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                      >
                        {filteredSuggestions.slice(0, 5).map((user) => (
                          <button
                            key={user.id}
                            onClick={() => {
                              tap();
                              setExcludedUsers((prev) => [...prev, user.username]);
                              setExcludeQuery("");
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 hover:bg-surface-hover
                              transition-colors text-left cursor-pointer"
                          >
                            <div className="w-7 h-7 rounded-full bg-accent/20 border border-accent/30
                              flex items-center justify-center text-[10px] font-bold text-accent shrink-0">
                              {user.avatarUrl ? (
                                <img src={user.avatarUrl} alt="" className="w-full h-full rounded-full object-cover" />
                              ) : (
                                (user.displayName || user.username)[0].toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">
                                {user.displayName || user.username}
                              </p>
                              <p className="text-[11px] text-muted">@{user.username}</p>
                            </div>
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Publish button */}
      <motion.button
        onClick={() => publishClip.mutate()}
        disabled={publishClip.isPending || tracks.length === 0}
        className="w-full flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover
          disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3.5 px-4 rounded-xl
          active:scale-[0.98] transition-all cursor-pointer"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        {publishClip.isPending ? (
          <HugeiconsIcon icon={Loading03Icon} size={18} className="animate-spin" />
        ) : (
          <HugeiconsIcon icon={SentIcon} size={18} />
        )}
        {publishClip.isPending ? "Posting..." : "Post clip"}
      </motion.button>

      {publishClip.isError && (
        <p className="text-danger text-xs text-center mt-3">
          {publishClip.error.message}
        </p>
      )}
    </div>
  );
}

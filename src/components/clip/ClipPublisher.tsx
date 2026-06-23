"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  PlusSignCircleIcon,
  Delete01Icon,
  Loading03Icon,
  SentIcon,
} from "@hugeicons/core-free-icons";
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
  const queryClient = useQueryClient();
  const [caption, setCaption] = useState("");
  const [isCloseFriends, setIsCloseFriends] = useState(false);
  const { tap, success, error: hapticError } = useHaptics();

  const publishClip = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/clips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: caption.trim() || undefined,
          isCloseFriendsOnly: isCloseFriends,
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

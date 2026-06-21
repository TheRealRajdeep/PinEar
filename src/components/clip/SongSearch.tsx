"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useInfiniteQuery } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Search01Icon,
  MusicNote01Icon,
  Cancel01Icon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import { PlatformBadge } from "./PlatformBadge";
import { formatDuration } from "@/lib/format";
import { useHaptics } from "@/hooks/useHaptics";
import { useDebounce } from "@/hooks/useDebounce";
import type { UnifiedSearchResult } from "@/server/music/types";

interface SongSearchProps {
  onSelect: (track: UnifiedSearchResult) => void;
  existingTracks: UnifiedSearchResult[];
}

const PAGE_SIZE = 10;

export function SongSearch({ onSelect, existingTracks }: SongSearchProps) {
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query.trim(), 500);
  const { tap } = useHaptics();

  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: ["songSearch", debouncedQuery],
    queryFn: async ({ pageParam = 0 }) => {
      const res = await fetch(
        `/api/search/songs?q=${encodeURIComponent(debouncedQuery)}&limit=${PAGE_SIZE}&offset=${pageParam}`
      );
      if (!res.ok) throw new Error("Search failed");
      return res.json() as Promise<{ results: UnifiedSearchResult[]; hasMore: boolean }>;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage.hasMore) return undefined;
      return allPages.length * PAGE_SIZE;
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 10 * 60 * 1000,
  });

  const results = data?.pages.flatMap((p) => p.results) || [];

  // Scroll-based infinite loading (works reliably on mobile)
  const handleScroll = useCallback(() => {
    if (!hasNextPage || isFetchingNextPage) return;
    const scrollBottom = window.innerHeight + window.scrollY;
    const docHeight = document.documentElement.scrollHeight;
    if (docHeight - scrollBottom < 300) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("touchmove", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("touchmove", handleScroll);
    };
  }, [handleScroll]);

  return (
    <div>
      <motion.h1
        className="text-xl font-bold mb-1"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        {existingTracks.length > 0 ? "Add another version" : "Search for a song"}
      </motion.h1>
      <motion.p
        className="text-muted text-sm mb-5"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.05 }}
      >
        {existingTracks.length > 0
          ? "Same song, different platform"
          : "Find it on SoundCloud or YouTube Music"}
      </motion.p>

      {/* Search input */}
      <motion.div
        className="relative mb-5"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="flex items-center gap-2 bg-surface border border-border rounded-2xl px-4 py-3 focus-within:border-accent/50 transition-colors">
          <HugeiconsIcon
            icon={isFetching && !isFetchingNextPage ? Loading03Icon : Search01Icon}
            size={18}
            className={`text-muted ${isFetching && !isFetchingNextPage ? "animate-spin" : ""}`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Song name, artist..."
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-muted/50"
            autoFocus
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="p-1 rounded-full hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={14} className="text-muted" />
            </button>
          )}
        </div>
      </motion.div>

      {/* Existing tracks */}
      {existingTracks.length > 0 && (
        <div className="mb-5">
          <p className="text-xs text-muted uppercase tracking-wider mb-2">
            Already added
          </p>
          <div className="flex flex-wrap gap-2">
            {existingTracks.map((t, i) => (
              <div
                key={i}
                className="flex items-center gap-2 bg-accent/10 border border-accent/20 rounded-xl px-3 py-1.5"
              >
                <PlatformBadge platform={t.platform} />
                <span className="text-xs truncate max-w-[120px]">{t.title}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      <AnimatePresence mode="wait">
        {isLoading && debouncedQuery.length >= 2 && (
          <motion.div
            key="loading"
            className="flex flex-col items-center py-12 text-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <HugeiconsIcon
              icon={Loading03Icon}
              size={24}
              className="animate-spin mb-2"
            />
            <p className="text-sm">Searching across platforms...</p>
          </motion.div>
        )}

        {!isLoading && results.length > 0 && (
          <motion.div
            key="results"
            className="space-y-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {results.map((track, i) => (
              <motion.button
                key={`${track.platform}-${track.externalId}`}
                className="w-full flex items-center gap-3 p-3 rounded-2xl hover:bg-surface-hover
                  active:scale-[0.98] transition-all cursor-pointer text-left group"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.3) }}
                onClick={() => {
                  tap();
                  onSelect(track);
                }}
              >
                {/* Album art */}
                <div className="w-12 h-12 rounded-xl bg-surface border border-border overflow-hidden flex-shrink-0">
                  {track.albumArtUrl ? (
                    <img
                      src={track.albumArtUrl}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <HugeiconsIcon
                        icon={MusicNote01Icon}
                        size={20}
                        className="text-muted"
                      />
                    </div>
                  )}
                </div>

                {/* Track info */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate group-hover:text-accent transition-colors">
                    {track.title}
                  </p>
                  <p className="text-xs text-muted truncate">{track.artist}</p>
                </div>

                {/* Platform + duration */}
                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <PlatformBadge platform={track.platform} />
                  {track.durationMs > 0 && (
                    <span className="text-[10px] text-muted">
                      {formatDuration(track.durationMs)}
                    </span>
                  )}
                </div>
              </motion.button>
            ))}

            {isFetchingNextPage && (
              <div className="flex justify-center py-4">
                <HugeiconsIcon
                  icon={Loading03Icon}
                  size={20}
                  className="text-accent animate-spin"
                />
              </div>
            )}
          </motion.div>
        )}

        {!isLoading && debouncedQuery.length >= 2 && results.length === 0 && (
          <motion.div
            key="empty"
            className="flex flex-col items-center py-12 text-center"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-12 h-12 rounded-2xl bg-surface border border-border flex items-center justify-center mb-3">
              <HugeiconsIcon icon={MusicNote01Icon} size={24} className="text-muted" />
            </div>
            <p className="text-sm text-muted">No results found</p>
            <p className="text-xs text-muted/60 mt-1">
              Try a different search term
            </p>
          </motion.div>
        )}

        {debouncedQuery.length < 2 && existingTracks.length === 0 && (
          <motion.div
            key="hint"
            className="flex flex-col items-center py-12 text-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-12 h-12 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-3">
              <HugeiconsIcon icon={Search01Icon} size={24} className="text-accent" />
            </div>
            <p className="text-sm text-muted">
              Search by song name or artist
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

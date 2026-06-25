"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { MusicNote02Icon, Loading03Icon } from "@hugeicons/core-free-icons";
import { ClipCard, type ClipData } from "@/components/clip/ClipCard";

type FeedPage = { clips: ClipData[]; nextCursor: string | null };
type FeedTab = "discover" | "following";

export default function FeedPage() {
  const { data: session } = useSession();
  const [tab, setTab] = useState<FeedTab>("discover");

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<FeedPage>({
    queryKey: ["feed", tab],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam as string);
      if (tab === "following") params.set("filter", "following");
      const qs = params.toString();
      const res = await fetch(`/api/clips${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to load feed");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 60 * 1000,
  });

  const loaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = loaderRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const clips = data?.pages.flatMap((p) => p.clips) || [];

  return (
    <div>
      <motion.div
        className="flex items-center justify-between mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-xl font-bold">Feed</h1>

        {session?.user && (
          <div className="relative flex bg-surface border border-border rounded-full p-0.5">
            {(["discover", "following"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`relative z-10 px-3.5 py-1 text-xs font-medium rounded-full transition-colors cursor-pointer ${
                  tab === t ? "text-white" : "text-muted hover:text-foreground"
                }`}
              >
                {tab === t && (
                  <motion.div
                    layoutId="feed-tab-pill"
                    className="absolute inset-0 bg-accent rounded-full"
                    transition={{ type: "spring", damping: 25, stiffness: 300 }}
                  />
                )}
                <span className="relative capitalize">{t}</span>
              </button>
            ))}
          </div>
        )}
      </motion.div>

      {isLoading && (
        <div className="flex flex-col items-center py-20">
          <HugeiconsIcon icon={Loading03Icon} size={24} className="text-accent animate-spin" />
        </div>
      )}

      <AnimatePresence mode="wait">
        {!isLoading && clips.length > 0 && (
          <motion.div
            key="clips"
            className="space-y-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {clips.map((clip, i) => (
              <motion.div
                key={clip.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <ClipCard clip={clip} />
              </motion.div>
            ))}
            <div ref={loaderRef} className="flex justify-center py-8">
              {isFetchingNextPage && (
                <HugeiconsIcon icon={Loading03Icon} size={20} className="text-accent animate-spin" />
              )}
            </div>
          </motion.div>
        )}

        {!isLoading && clips.length === 0 && (
          <motion.div
            key="empty"
            className="flex flex-col items-center justify-center py-20 text-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
              <HugeiconsIcon icon={MusicNote02Icon} size={32} className="text-accent" />
            </div>
            {tab === "following" ? (
              <>
                <h2 className="text-lg font-semibold mb-1">Nothing here yet</h2>
                <p className="text-muted text-sm max-w-xs mb-4">
                  Follow people to see their clips here.
                </p>
                <button
                  onClick={() => setTab("discover")}
                  className="px-4 py-2 bg-accent text-white text-sm font-medium rounded-full hover:bg-accent-hover transition-colors active:scale-[0.97] cursor-pointer"
                >
                  Discover people
                </button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold mb-1">Your feed is empty</h2>
                <p className="text-muted text-sm max-w-xs">
                  {session?.user
                    ? "Create your first clip to get started."
                    : "Sign in to see clips from people you follow."}
                </p>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

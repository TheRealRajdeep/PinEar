"use client";

import { useState, useRef, useEffect } from "react";
import { useParams } from "next/navigation";
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  MusicNote02Icon,
  Settings01Icon,
  Calendar03Icon,
  RepeatIcon,
  AlertCircleIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { ClipCard } from "@/components/clip/ClipCard";
import type { ClipData } from "@/components/clip/ClipCard";
import { FollowListModal } from "@/components/follow/FollowListModal";

type ProfileTab = "clips" | "reposts";

type UserProfile = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  isPrivate: boolean;
  createdAt: string;
  isFollowing: boolean;
  isCloseFriend: boolean;
  isOwnProfile: boolean;
  _count: {
    followers: number;
    following: number;
    clips: number;
    reposts: number;
  };
};

export default function ProfilePage() {
  const params = useParams<{ username: string }>();
  const queryClient = useQueryClient();
  const [listModal, setListModal] = useState<"followers" | "following" | null>(null);
  const [profileTab, setProfileTab] = useState<ProfileTab>("clips");

  const { data: user, isLoading, isError, refetch } = useQuery<UserProfile>({
    queryKey: ["user", params.username],
    queryFn: async () => {
      const res = await fetch(`/api/users/${params.username}`);
      if (!res.ok) throw new Error("User not found");
      return res.json();
    },
  });

  const toggleFollow = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/users/${params.username}/follow`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Failed to follow");
      return res.json() as Promise<{ following: boolean }>;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["user", params.username] });
      const prev = queryClient.getQueryData<UserProfile>(["user", params.username]);
      if (prev) {
        queryClient.setQueryData<UserProfile>(["user", params.username], {
          ...prev,
          isFollowing: !prev.isFollowing,
          _count: {
            ...prev._count,
            followers: prev._count.followers + (prev.isFollowing ? -1 : 1),
          },
        });
      }
      return { prev };
    },
    onError: (_err, _vars, context) => {
      if (context?.prev) {
        queryClient.setQueryData(["user", params.username], context.prev);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["user", params.username] });
    },
  });

  if (isLoading) {
    return (
      <div>
        <div className="flex items-start gap-4 mb-4">
          <div className="w-20 h-20 rounded-full bg-surface-hover animate-pulse shrink-0" />
          <div className="flex-1 space-y-3 pt-2">
            <div className="w-36 h-5 bg-surface-hover rounded-full animate-pulse" />
            <div className="w-24 h-3 bg-surface-hover rounded-full animate-pulse" />
          </div>
        </div>
        <div className="w-48 h-3 bg-surface-hover rounded-full animate-pulse mb-4" />
        <div className="flex gap-4 mb-6">
          <div className="w-16 h-4 bg-surface-hover rounded-full animate-pulse" />
          <div className="w-20 h-4 bg-surface-hover rounded-full animate-pulse" />
          <div className="w-20 h-4 bg-surface-hover rounded-full animate-pulse" />
        </div>
        <div className="w-28 h-3 bg-surface-hover rounded-full animate-pulse mb-8" />
        <div className="space-y-4 pt-6">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-48 bg-surface-hover rounded-2xl animate-pulse" style={{ opacity: 1 - i * 0.3 }} />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4">
          <HugeiconsIcon icon={AlertCircleIcon} size={32} className="text-red-500" />
        </div>
        <h2 className="text-lg font-semibold mb-1">Couldn&apos;t load profile</h2>
        <p className="text-muted text-sm max-w-xs mb-4">Check your connection and try again.</p>
        <button
          onClick={() => refetch()}
          className="px-4 py-2 bg-accent text-white text-sm font-medium rounded-full hover:bg-accent-hover transition-colors active:scale-[0.97] cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <h2 className="text-lg font-semibold mb-1">User not found</h2>
        <p className="text-muted text-sm">This profile doesn&apos;t exist.</p>
      </div>
    );
  }

  return (
    <div>
      <motion.div
        className="mb-8"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="flex items-start gap-4 mb-4">
          <div className="w-20 h-20 rounded-full bg-accent/20 border-2 border-accent/30 flex items-center justify-center text-2xl font-bold text-accent shrink-0">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.username}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              (user.displayName || user.username)[0].toUpperCase()
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold truncate">
                {user.displayName || user.username}
              </h1>
              {user.isOwnProfile && (
                <Link
                  href="/settings"
                  className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors"
                >
                  <HugeiconsIcon icon={Settings01Icon} size={18} className="text-muted" />
                </Link>
              )}
            </div>
            <p className="text-sm text-muted">@{user.username}</p>
          </div>
        </div>

        {user.bio && (
          <p className="text-sm text-foreground/80 mb-4">{user.bio}</p>
        )}

        <div className="flex items-center flex-wrap gap-1 text-sm mb-4">
          <div className="px-2 py-1 rounded-lg">
            <span className="font-semibold">{user._count.clips}</span>
            <span className="text-muted ml-1">clips</span>
          </div>
          <button
            onClick={() => setListModal("followers")}
            className="px-2 py-1 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <span className="font-semibold">{user._count.followers}</span>
            <span className="text-muted ml-1">followers</span>
          </button>
          <button
            onClick={() => setListModal("following")}
            className="px-2 py-1 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <span className="font-semibold">{user._count.following}</span>
            <span className="text-muted ml-1">following</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted mb-6">
          <HugeiconsIcon icon={Calendar03Icon} size={14} />
          <span>
            Joined{" "}
            {new Date(user.createdAt).toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </span>
        </div>

        {!user.isOwnProfile && (
          <div className="flex gap-2">
            <button
              onClick={() => toggleFollow.mutate()}
              disabled={toggleFollow.isPending}
              className={`flex-1 py-2 px-4 rounded-xl text-sm font-medium transition-all active:scale-[0.98] cursor-pointer ${
                user.isFollowing
                  ? "bg-surface border border-border text-foreground hover:bg-surface-hover"
                  : "bg-accent text-white hover:bg-accent-hover"
              }`}
            >
              {user.isFollowing ? "Following" : "Follow"}
            </button>

          </div>
        )}
      </motion.div>

      {/* Clips / Reposts tabs */}
      <div className="relative flex bg-surface border border-border rounded-full p-0.5 mb-6 w-fit">
        {(["clips", "reposts"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setProfileTab(t)}
            className={`relative z-10 px-4 py-1.5 text-xs font-medium rounded-full transition-colors cursor-pointer ${
              profileTab === t ? "text-white" : "text-muted hover:text-foreground"
            }`}
          >
            {profileTab === t && (
              <motion.div
                layoutId="profile-tab-pill"
                className="absolute inset-0 bg-accent rounded-full"
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
              />
            )}
            <span className="relative capitalize">{t}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        {profileTab === "clips" ? (
          <motion.div key="clips" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ProfileClips userId={user.id} clipCount={user._count.clips} />
          </motion.div>
        ) : (
          <motion.div key="reposts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ProfileReposts userId={user.id} repostCount={user._count.reposts} />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {listModal && (
          <FollowListModal
            username={params.username}
            type={listModal}
            onClose={() => setListModal(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ProfileClips({ userId, clipCount }: { userId: string; clipCount: number }) {
  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<{ clips: ClipData[]; nextCursor: string | null }>({
    queryKey: ["clips", userId],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ userId });
      if (pageParam) params.set("cursor", pageParam as string);
      const res = await fetch(`/api/clips?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load clips");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: clipCount > 0,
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

  if (clipCount === 0 || (!isLoading && clips.length === 0)) {
    return (
      <motion.div
        className="flex flex-col items-center justify-center py-16 text-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <div className="w-14 h-14 rounded-2xl bg-surface border border-border flex items-center justify-center mb-3">
          <HugeiconsIcon icon={MusicNote02Icon} size={24} className="text-muted" />
        </div>
        <p className="text-sm text-muted">No clips yet</p>
      </motion.div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {clips.map((clip) => (
        <ClipCard key={clip.id} clip={clip} />
      ))}
      <div ref={loaderRef} className="flex justify-center py-8">
        {isFetchingNextPage && (
          <HugeiconsIcon icon={Loading03Icon} size={20} className="text-accent animate-spin" />
        )}
      </div>
    </div>
  );
}

function ProfileReposts({ userId, repostCount }: { userId: string; repostCount: number }) {
  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<{ clips: ClipData[]; nextCursor: string | null }>({
    queryKey: ["reposts", userId],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ userId, type: "reposts" });
      if (pageParam) params.set("cursor", pageParam as string);
      const res = await fetch(`/api/clips?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load reposts");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: repostCount > 0,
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

  if (repostCount === 0 || (!isLoading && clips.length === 0)) {
    return (
      <motion.div
        className="flex flex-col items-center justify-center py-16 text-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <div className="w-14 h-14 rounded-2xl bg-surface border border-border flex items-center justify-center mb-3">
          <HugeiconsIcon icon={RepeatIcon} size={24} className="text-muted" />
        </div>
        <p className="text-sm text-muted">No reposts yet</p>
      </motion.div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {clips.map((clip) => (
        <ClipCard key={clip.id} clip={clip} />
      ))}
      <div ref={loaderRef} className="flex justify-center py-8">
        {isFetchingNextPage && (
          <HugeiconsIcon icon={Loading03Icon} size={20} className="text-accent animate-spin" />
        )}
      </div>
    </div>
  );
}

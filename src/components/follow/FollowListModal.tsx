"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  UserAdd01Icon,
  Tick02Icon,
  UserGroupIcon,
  Loading03Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useHaptics } from "@/hooks/useHaptics";

type FollowUser = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  isFollowing: boolean;
  isOwnProfile: boolean;
};

type FollowPage = {
  users: FollowUser[];
  nextCursor: string | null;
};

type FollowListModalProps = {
  username: string;
  type: "followers" | "following";
  onClose: () => void;
};

export function FollowListModal({ username, type, onClose }: FollowListModalProps) {
  const queryClient = useQueryClient();
  const { tap } = useHaptics();
  const loaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<FollowPage>({
    queryKey: ["follow-list", username, type],
    queryFn: async ({ pageParam }) => {
      const url = pageParam
        ? `/api/users/${username}/${type}?cursor=${pageParam}`
        : `/api/users/${username}/${type}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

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

  const users = data?.pages.flatMap((p) => p.users) || [];

  return (
    <>
      {/* Backdrop */}
      <motion.div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        onClick={onClose}
      />

      {/* Sheet */}
      <motion.div
        className="fixed z-50 top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2
          w-[calc(100%-2rem)] max-w-md
          bg-background border border-border rounded-2xl
          max-h-[85vh] lg:max-h-[70vh] flex flex-col"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3 pt-2 border-b border-border">
          <h2 className="text-base font-semibold capitalize">{type}</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} className="text-muted" />
          </button>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <div className="space-y-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-10 h-10 rounded-full bg-surface animate-pulse" />
                  <div className="flex-1 space-y-2">
                    <div className="w-24 h-3 bg-surface rounded animate-pulse" />
                    <div className="w-16 h-2.5 bg-surface rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : users.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-surface border border-border flex items-center justify-center mb-3">
                <HugeiconsIcon icon={UserGroupIcon} size={22} className="text-muted" />
              </div>
              <p className="text-sm text-muted">
                {type === "followers" ? "No followers yet" : "Not following anyone"}
              </p>
            </div>
          ) : (
            <>
              {users.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  profileUsername={username}
                  onClose={onClose}
                />
              ))}
              <div ref={loaderRef} className="py-4 flex justify-center">
                {isFetchingNextPage && (
                  <HugeiconsIcon icon={Loading03Icon} size={18} className="text-muted animate-spin" />
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </>
  );
}

function UserRow({
  user,
  profileUsername,
  onClose,
}: {
  user: FollowUser;
  profileUsername: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { tap, success } = useHaptics();

  const toggleFollow = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/users/${user.username}/follow`, { method: "POST" });
      if (!res.ok) throw new Error("Failed");
      return res.json() as Promise<{ following: boolean }>;
    },
    onMutate: async () => {
      const key = ["follow-list", profileUsername];
      await queryClient.cancelQueries({ queryKey: key });

      queryClient.setQueriesData<{ pages: FollowPage[]; pageParams: unknown[] }>(
        { queryKey: key },
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              users: page.users.map((u) =>
                u.id === user.id ? { ...u, isFollowing: !u.isFollowing } : u
              ),
            })),
          };
        }
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["follow-list", profileUsername] });
      queryClient.invalidateQueries({ queryKey: ["user", profileUsername] });
    },
    onSuccess: () => success(),
  });

  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-surface-hover/50 transition-colors">
      <Link
        href={`/profile/${user.username}`}
        onClick={onClose}
        className="flex items-center gap-3 flex-1 min-w-0"
      >
        <div className="w-10 h-10 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center text-sm font-bold text-accent shrink-0">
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
          <p className="text-xs text-muted">@{user.username}</p>
        </div>
      </Link>

      {!user.isOwnProfile && (
        <button
          onClick={() => {
            tap();
            toggleFollow.mutate();
          }}
          disabled={toggleFollow.isPending}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all active:scale-[0.96] cursor-pointer ${
            user.isFollowing
              ? "bg-surface border border-border text-muted hover:bg-surface-hover"
              : "bg-accent text-white hover:bg-accent-hover"
          }`}
        >
          <HugeiconsIcon
            icon={user.isFollowing ? Tick02Icon : UserAdd01Icon}
            size={14}
          />
          {user.isFollowing ? "Following" : "Follow"}
        </button>
      )}
    </div>
  );
}

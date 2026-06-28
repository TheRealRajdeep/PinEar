"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  SearchIcon,
  UserGroupIcon,
  Loading03Icon,
  UserAdd01Icon,
  Tick02Icon,
  Cancel01Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { useDebounce } from "@/hooks/useDebounce";
import { useHaptics } from "@/hooks/useHaptics";

type SearchUser = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  isFollowing: boolean;
  isOwnProfile: boolean;
  _count: { followers: number };
};

type SearchPage = {
  users: SearchUser[];
  nextCursor: string | null;
};

export default function SearchPage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const { tap, success } = useHaptics();
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 300);
  const inputRef = useRef<HTMLInputElement>(null);
  const loaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<SearchPage>({
    queryKey: ["search-users", debouncedQuery],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      params.set("q", debouncedQuery);
      if (pageParam) params.set("cursor", pageParam as string);
      const res = await fetch(`/api/search/users?${params}`);
      if (!res.ok) throw new Error("Search failed");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: debouncedQuery.length >= 1,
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
    <div>
      {/* Search input */}
      <motion.div
        className="mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="relative">
          <HugeiconsIcon
            icon={SearchIcon}
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people..."
            className="w-full bg-surface border border-border rounded-xl pl-10 pr-10 py-2.5 text-sm
              outline-none focus:border-accent/50 transition-colors placeholder:text-muted/50"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 rounded-md hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <HugeiconsIcon icon={Cancel01Icon} size={14} className="text-muted" />
            </button>
          )}
        </div>
      </motion.div>

      <AnimatePresence mode="wait">
        {/* Empty state — no query */}
        {!debouncedQuery && (
          <motion.div
            key="empty"
            className="flex flex-col items-center justify-center py-20 text-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
              <HugeiconsIcon icon={UserGroupIcon} size={32} className="text-accent" />
            </div>
            <h2 className="text-lg font-semibold mb-1">Find people</h2>
            <p className="text-muted text-sm max-w-xs">
              Search by username or display name to discover people.
            </p>
          </motion.div>
        )}

        {/* Loading skeletons */}
        {debouncedQuery && isLoading && (
          <motion.div
            key="loading"
            className="space-y-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-3" style={{ opacity: 1 - i * 0.15 }}>
                <div className="w-11 h-11 rounded-full bg-surface-hover animate-pulse shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="w-28 h-3 bg-surface-hover rounded-full animate-pulse" />
                  <div className="w-20 h-2.5 bg-surface-hover rounded-full animate-pulse" />
                </div>
                <div className="w-16 h-7 bg-surface-hover rounded-full animate-pulse" />
              </div>
            ))}
          </motion.div>
        )}

        {/* Results */}
        {debouncedQuery && !isLoading && users.length > 0 && (
          <motion.div
            key="results"
            className="space-y-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {users.map((user, i) => (
              <motion.div
                key={user.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
              >
                <UserResult
                  user={user}
                  clipId={null}
                />
              </motion.div>
            ))}
            <div ref={loaderRef} className="flex justify-center py-6">
              {isFetchingNextPage && (
                <HugeiconsIcon icon={Loading03Icon} size={18} className="text-muted animate-spin" />
              )}
            </div>
          </motion.div>
        )}

        {/* No results */}
        {debouncedQuery && !isLoading && users.length === 0 && (
          <motion.div
            key="no-results"
            className="flex flex-col items-center justify-center py-20 text-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-16 h-16 rounded-2xl bg-surface border border-border flex items-center justify-center mb-4">
              <HugeiconsIcon icon={SearchIcon} size={28} className="text-muted" />
            </div>
            <h2 className="text-lg font-semibold mb-1">No results</h2>
            <p className="text-muted text-sm max-w-xs">
              No one matches &ldquo;{debouncedQuery}&rdquo;
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function UserResult({ user }: { user: SearchUser; clipId: null }) {
  const queryClient = useQueryClient();
  const { tap, success } = useHaptics();

  const toggleFollow = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/users/${user.username}/follow`, { method: "POST" });
      if (!res.ok) throw new Error("Failed");
      return res.json() as Promise<{ following: boolean }>;
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["search-users"] });
      queryClient.setQueriesData<{ pages: SearchPage[]; pageParams: unknown[] }>(
        { queryKey: ["search-users"] },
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
      queryClient.invalidateQueries({ queryKey: ["search-users"] });
    },
    onSuccess: () => success(),
  });

  return (
    <div className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-hover/50 transition-colors">
      <Link
        href={`/profile/${user.username}`}
        className="flex items-center gap-3 flex-1 min-w-0"
      >
        <div className="w-11 h-11 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center text-sm font-bold text-accent shrink-0">
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt="" className="w-full h-full rounded-full object-cover" />
          ) : (
            (user.displayName || user.username)[0].toUpperCase()
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">
            {user.displayName || user.username}
          </p>
          <p className="text-xs text-muted">@{user.username}</p>
          {user.bio && (
            <p className="text-xs text-muted/70 truncate mt-0.5">{user.bio}</p>
          )}
        </div>
      </Link>

      {!user.isOwnProfile && (
        <button
          onClick={() => {
            tap();
            toggleFollow.mutate();
          }}
          disabled={toggleFollow.isPending}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium transition-all active:scale-[0.96] cursor-pointer shrink-0 ${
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

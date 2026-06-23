"use client";

import { useParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  MusicNote02Icon,
  Settings01Icon,
  PencilEdit01Icon,
  Calendar03Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { ClipCard } from "@/components/clip/ClipCard";
import type { ClipData } from "@/components/clip/ClipCard";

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
  };
};

export default function ProfilePage() {
  const params = useParams<{ username: string }>();
  const queryClient = useQueryClient();

  const { data: user, isLoading } = useQuery<UserProfile>({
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
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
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

        <div className="flex items-center gap-4 text-sm mb-4">
          <div>
            <span className="font-semibold">{user._count.clips}</span>
            <span className="text-muted ml-1">clips</span>
          </div>
          <div>
            <span className="font-semibold">{user._count.followers}</span>
            <span className="text-muted ml-1">followers</span>
          </div>
          <div>
            <span className="font-semibold">{user._count.following}</span>
            <span className="text-muted ml-1">following</span>
          </div>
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

            {user.isFollowing && (
              <button className="py-2 px-4 rounded-xl text-sm font-medium bg-surface border border-border hover:bg-surface-hover transition-all active:scale-[0.98] cursor-pointer">
                <HugeiconsIcon icon={PencilEdit01Icon} size={16} />
              </button>
            )}
          </div>
        )}
      </motion.div>

      <ProfileClips userId={user.id} clipCount={user._count.clips} />
    </div>
  );
}

function ProfileClips({ userId, clipCount }: { userId: string; clipCount: number }) {
  const { data, isLoading } = useQuery<{ clips: ClipData[] }>({
    queryKey: ["clips", userId],
    queryFn: async () => {
      const res = await fetch(`/api/clips?userId=${userId}`);
      if (!res.ok) throw new Error("Failed to load clips");
      return res.json();
    },
    enabled: clipCount > 0,
  });

  if (clipCount === 0 || (!isLoading && !data?.clips?.length)) {
    return (
      <div className="border-t border-border pt-6">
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
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="border-t border-border pt-6 flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="border-t border-border pt-6 space-y-4">
      {data!.clips.map((clip) => (
        <ClipCard key={clip.id} clip={clip} />
      ))}
    </div>
  );
}

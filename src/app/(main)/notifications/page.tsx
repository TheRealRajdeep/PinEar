"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Notification02Icon,
  FavouriteIcon,
  Comment01Icon,
  RepeatIcon,
  UserAdd01Icon,
  AtIcon,
  Loading03Icon,
  AlertCircleIcon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { timeAgo } from "@/lib/format";
import type { IconSvgElement } from "@hugeicons/react";

type NotificationActor = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

type NotificationClip = {
  id: string;
  caption: string | null;
  tracks: { title: string; artist: string; albumArtUrl: string | null }[];
};

type Notification = {
  id: string;
  type: "LIKE" | "COMMENT" | "REPOST" | "FOLLOW" | "MENTION";
  isRead: boolean;
  createdAt: string;
  actor: NotificationActor;
  clip: NotificationClip | null;
};

type NotifPage = {
  notifications: Notification[];
  nextCursor: string | null;
};

const NOTIF_CONFIG: Record<
  Notification["type"],
  { icon: IconSvgElement; color: string; verb: string }
> = {
  LIKE: { icon: FavouriteIcon, color: "text-red-500", verb: "liked your clip" },
  COMMENT: { icon: Comment01Icon, color: "text-blue-500", verb: "commented on your clip" },
  REPOST: { icon: RepeatIcon, color: "text-emerald-500", verb: "reposted your clip" },
  FOLLOW: { icon: UserAdd01Icon, color: "text-accent", verb: "started following you" },
  MENTION: { icon: AtIcon, color: "text-purple-500", verb: "mentioned you in a comment" },
};

export default function NotificationsPage() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const loaderRef = useRef<HTMLDivElement>(null);

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<NotifPage>({
    queryKey: ["notifications"],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam as string);
      const qs = params.toString();
      const res = await fetch(`/api/notifications${qs ? `?${qs}` : ""}`);
      if (!res.ok) throw new Error("Failed to load");
      return res.json();
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    enabled: !!session?.user,
  });

  const markedRef = useRef(false);
  useEffect(() => {
    if (markedRef.current || isLoading || !data?.pages.length) return;
    const hasUnread = data.pages.some((p) => p.notifications.some((n) => !n.isRead));
    if (!hasUnread) return;
    markedRef.current = true;

    fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }).then(() => {
      queryClient.setQueryData(["unread-count"], { count: 0 });
    }).catch(() => {});
  }, [isLoading, data, queryClient]);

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

  const notifications = data?.pages.flatMap((p) => p.notifications) || [];

  return (
    <div>
      <motion.h1
        className="text-xl font-bold mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        Notifications
      </motion.h1>

      {isLoading && (
        <div className="space-y-1">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3 px-4 py-3" style={{ opacity: 1 - i * 0.12 }}>
              <div className="w-10 h-10 rounded-full bg-surface-hover animate-pulse shrink-0" />
              <div className="flex-1 space-y-2 pt-1">
                <div className="w-48 h-3 bg-surface-hover rounded-full animate-pulse" />
                <div className="w-24 h-2.5 bg-surface-hover rounded-full animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      )}

      {isError && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4">
            <HugeiconsIcon icon={AlertCircleIcon} size={32} className="text-red-500" />
          </div>
          <h2 className="text-lg font-semibold mb-1">Something went wrong</h2>
          <p className="text-muted text-sm max-w-xs mb-4">Couldn&apos;t load notifications.</p>
          <button
            onClick={() => refetch()}
            className="px-4 py-2 bg-accent text-white text-sm font-medium rounded-full hover:bg-accent-hover transition-colors active:scale-[0.97] cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {!isLoading && notifications.length > 0 && (
          <motion.div
            key="list"
            className="space-y-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {notifications.map((notif, i) => (
              <NotificationItem key={notif.id} notif={notif} index={i} />
            ))}
            <div ref={loaderRef} className="flex justify-center py-8">
              {isFetchingNextPage && (
                <HugeiconsIcon icon={Loading03Icon} size={20} className="text-accent animate-spin" />
              )}
            </div>
          </motion.div>
        )}

        {!isLoading && notifications.length === 0 && (
          <motion.div
            key="empty"
            className="flex flex-col items-center justify-center py-20 text-center"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
              <HugeiconsIcon icon={Notification02Icon} size={32} className="text-accent" />
            </div>
            <h2 className="text-lg font-semibold mb-1">No notifications yet</h2>
            <p className="text-muted text-sm max-w-xs">
              When someone likes, comments, or reposts your clips, you&apos;ll see it here.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NotificationItem({ notif, index }: { notif: Notification; index: number }) {
  const config = NOTIF_CONFIG[notif.type];
  const track = notif.clip?.tracks[0];

  const href = notif.type === "FOLLOW"
    ? `/profile/${notif.actor.username}`
    : notif.clip
    ? `/feed`
    : `/profile/${notif.actor.username}`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.03 }}
    >
      <Link
        href={href}
        className={`flex items-start gap-3 px-4 py-3 rounded-xl transition-colors hover:bg-surface-hover ${
          !notif.isRead ? "bg-accent/[0.04]" : ""
        }`}
      >
        {/* Avatar */}
        <div className="relative shrink-0">
          <div className="w-10 h-10 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center overflow-hidden">
            {notif.actor.avatarUrl ? (
              <img src={notif.actor.avatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-sm font-bold text-accent">
                {(notif.actor.displayName || notif.actor.username)[0].toUpperCase()}
              </span>
            )}
          </div>
          <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-background border border-border flex items-center justify-center`}>
            <HugeiconsIcon icon={config.icon} size={11} className={config.color} />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <p className="text-sm leading-relaxed">
            <span className="font-semibold">
              {notif.actor.displayName || notif.actor.username}
            </span>{" "}
            <span className="text-foreground/80">{config.verb}</span>
          </p>
          {track && (
            <p className="text-xs text-muted truncate mt-0.5">
              {track.title} · {track.artist}
            </p>
          )}
          <div className="flex items-center gap-1.5 mt-1">
            <p className="text-[11px] text-muted/70">{timeAgo(notif.createdAt)}</p>
            {!notif.isRead && (
              <div className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            )}
          </div>
        </div>

        {/* Album art preview */}
        {track?.albumArtUrl && (
          <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-surface-hover">
            <img src={track.albumArtUrl} alt="" className="w-full h-full object-cover" />
          </div>
        )}
      </Link>
    </motion.div>
  );
}

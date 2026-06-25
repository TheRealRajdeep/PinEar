"use client";

import { useEffect, useRef, useState, useCallback, Fragment } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Cancel01Icon,
  SentIcon,
  Loading03Icon,
  Comment01Icon,
  Delete01Icon,
} from "@hugeicons/core-free-icons";
import Link from "next/link";
import { timeAgo } from "@/lib/format";
import { useHaptics } from "@/hooks/useHaptics";

type CommentUser = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

type Comment = {
  id: string;
  content: string;
  createdAt: string;
  user: CommentUser;
  isOwn: boolean;
};

type CommentPage = {
  comments: Comment[];
  nextCursor: string | null;
};

type MentionSuggestion = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

function getMentionQuery(text: string, cursorPos: number): string | null {
  const before = text.slice(0, cursorPos);
  const match = before.match(/@(\w*)$/);
  return match ? match[1] : null;
}

type CommentSheetProps = {
  clipId: string;
  clipOwnerId: string;
  currentUserId: string | undefined;
  onClose: () => void;
  onCountChange: (delta: number) => void;
};

export function CommentSheet({
  clipId,
  clipOwnerId,
  currentUserId,
  onClose,
  onCountChange,
}: CommentSheetProps) {
  const queryClient = useQueryClient();
  const { tap, success } = useHaptics();
  const [input, setInput] = useState("");
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [debouncedMention, setDebouncedMention] = useState<string | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const loaderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMentionIdx(0);
    if (mentionQuery === null || mentionQuery.length === 0) {
      setDebouncedMention(null);
      return;
    }
    const t = setTimeout(() => setDebouncedMention(mentionQuery), 250);
    return () => clearTimeout(t);
  }, [mentionQuery]);

  const { data: mentionResults } = useQuery<MentionSuggestion[]>({
    queryKey: ["mention-search", debouncedMention],
    queryFn: async () => {
      const res = await fetch(`/api/search/users?q=${encodeURIComponent(debouncedMention!)}`);
      if (!res.ok) return [];
      const json = await res.json();
      return json.users.slice(0, 5);
    },
    enabled: debouncedMention !== null && debouncedMention.length > 0,
  });

  const suggestions = mentionQuery !== null && mentionQuery.length > 0 ? (mentionResults || []) : [];

  const insertMention = useCallback((username: string) => {
    const el = inputRef.current;
    if (!el) return;
    const cursor = el.selectionStart ?? input.length;
    const before = input.slice(0, cursor);
    const atIdx = before.lastIndexOf("@");
    if (atIdx === -1) return;
    const newInput = input.slice(0, atIdx) + `@${username} ` + input.slice(cursor);
    setInput(newInput);
    setMentionQuery(null);
    setDebouncedMention(null);
    requestAnimationFrame(() => {
      const newCursor = atIdx + username.length + 2;
      el.setSelectionRange(newCursor, newCursor);
      el.focus();
    });
  }, [input]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInput(val);
    const cursor = e.target.selectionStart ?? val.length;
    setMentionQuery(getMentionQuery(val, cursor));
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 300);
  }, []);

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery<CommentPage>({
    queryKey: ["comments", clipId],
    queryFn: async ({ pageParam }) => {
      const url = pageParam
        ? `/api/clips/${clipId}/comments?cursor=${pageParam}`
        : `/api/clips/${clipId}/comments`;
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

  const addComment = useMutation({
    mutationFn: async (content: string) => {
      const res = await fetch(`/api/clips/${clipId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error("Failed to post");
      return res.json() as Promise<Comment>;
    },
    onSuccess: (newComment) => {
      success();
      queryClient.setQueryData<{ pages: CommentPage[]; pageParams: unknown[] }>(
        ["comments", clipId],
        (old) => {
          if (!old) return old;
          const firstPage = old.pages[0];
          return {
            ...old,
            pages: [
              { ...firstPage, comments: [newComment, ...firstPage.comments] },
              ...old.pages.slice(1),
            ],
          };
        }
      );
      onCountChange(1);
      setInput("");
      setMentionQuery(null);
      setDebouncedMention(null);
    },
  });

  const deleteComment = useMutation({
    mutationFn: async (commentId: string) => {
      const res = await fetch(`/api/clips/${clipId}/comments/${commentId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete");
    },
    onSuccess: (_data, commentId) => {
      queryClient.setQueryData<{ pages: CommentPage[]; pageParams: unknown[] }>(
        ["comments", clipId],
        (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              comments: page.comments.filter((c) => c.id !== commentId),
            })),
          };
        }
      );
      onCountChange(-1);
    },
  });

  const handleSubmit = () => {
    const content = input.trim();
    if (!content || addComment.isPending) return;
    tap();
    addComment.mutate(content);
  };

  const comments = data?.pages.flatMap((p) => p.comments) || [];
  const isClipOwner = currentUserId === clipOwnerId;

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
        <div className="flex items-center justify-between px-4 pb-3 pt-4 border-b border-border">
          <h2 className="text-base font-semibold">Comments</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} className="text-muted" />
          </button>
        </div>

        {/* Comments list */}
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {isLoading ? (
            <div className="space-y-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-start gap-3 px-4 py-3">
                  <div className="w-8 h-8 rounded-full bg-surface animate-pulse shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="w-20 h-3 bg-surface rounded animate-pulse" />
                    <div className="w-full h-3 bg-surface rounded animate-pulse" />
                    <div className="w-2/3 h-3 bg-surface rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : comments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="w-12 h-12 rounded-2xl bg-surface border border-border flex items-center justify-center mb-3">
                <HugeiconsIcon icon={Comment01Icon} size={22} className="text-muted" />
              </div>
              <p className="text-sm text-muted">No comments yet</p>
              <p className="text-xs text-muted/60 mt-1">Be the first to comment</p>
            </div>
          ) : (
            <>
              {comments.map((comment) => (
                <div key={comment.id} className="flex items-start gap-3 px-4 py-3 group">
                  <Link
                    href={`/profile/${comment.user.username}`}
                    onClick={onClose}
                    className="w-8 h-8 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center text-[10px] font-bold text-accent shrink-0"
                  >
                    {comment.user.avatarUrl ? (
                      <img src={comment.user.avatarUrl} alt="" className="w-full h-full rounded-full object-cover" />
                    ) : (
                      (comment.user.displayName || comment.user.username)[0].toUpperCase()
                    )}
                  </Link>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <Link
                        href={`/profile/${comment.user.username}`}
                        onClick={onClose}
                        className="text-sm font-semibold hover:underline"
                      >
                        {comment.user.displayName || comment.user.username}
                      </Link>
                      <span className="text-[11px] text-muted shrink-0">
                        {timeAgo(comment.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap break-words mt-0.5">
                      <CommentContent text={comment.content} onNavigate={onClose} />
                    </p>
                  </div>
                  {(comment.isOwn || isClipOwner) && (
                    <button
                      onClick={() => {
                        tap();
                        deleteComment.mutate(comment.id);
                      }}
                      className="p-1 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-danger/10 transition-all cursor-pointer shrink-0 mt-1"
                    >
                      <HugeiconsIcon icon={Delete01Icon} size={14} className="text-danger" />
                    </button>
                  )}
                </div>
              ))}
              <div ref={loaderRef} className="py-4 flex justify-center">
                {isFetchingNextPage && (
                  <HugeiconsIcon icon={Loading03Icon} size={18} className="text-muted animate-spin" />
                )}
              </div>
            </>
          )}
        </div>

        {/* Input */}
        {currentUserId && (
          <div className="relative border-t border-border px-4 py-3 flex items-center gap-2">
            <AnimatePresence>
              {suggestions.length > 0 && (
                <motion.div
                  className="absolute bottom-full left-4 right-4 mb-1 bg-background border border-border rounded-xl overflow-hidden shadow-lg"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.15 }}
                >
                  {suggestions.map((user, i) => (
                    <button
                      key={user.id}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        tap();
                        insertMention(user.username);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                        i === mentionIdx ? "bg-accent/10" : "hover:bg-surface-hover"
                      }`}
                    >
                      <div className="w-7 h-7 rounded-full bg-accent/20 border border-accent/30 flex items-center justify-center text-[10px] font-bold text-accent shrink-0 overflow-hidden">
                        {user.avatarUrl ? (
                          <img src={user.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          (user.displayName || user.username)[0].toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {user.displayName || user.username}
                        </p>
                        <p className="text-[11px] text-muted truncate">@{user.username}</p>
                      </div>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            <input
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                if (suggestions.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIdx((i) => Math.min(i + 1, suggestions.length - 1));
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIdx((i) => Math.max(i - 1, 0));
                    return;
                  }
                  if (e.key === "Tab" || e.key === "Enter") {
                    e.preventDefault();
                    insertMention(suggestions[mentionIdx].username);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setMentionQuery(null);
                    setDebouncedMention(null);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Add a comment..."
              maxLength={500}
              className="flex-1 bg-surface border border-border rounded-xl px-3 py-2 text-sm
                outline-none focus:border-accent/50 transition-colors placeholder:text-muted/50"
            />
            <button
              onClick={handleSubmit}
              disabled={!input.trim() || addComment.isPending}
              className="p-2 rounded-xl bg-accent text-white disabled:opacity-30 hover:bg-accent-hover
                transition-all active:scale-[0.95] cursor-pointer disabled:cursor-not-allowed"
            >
              {addComment.isPending ? (
                <HugeiconsIcon icon={Loading03Icon} size={18} className="animate-spin" />
              ) : (
                <HugeiconsIcon icon={SentIcon} size={18} />
              )}
            </button>
          </div>
        )}
      </motion.div>
    </>
  );
}

function CommentContent({ text, onNavigate }: { text: string; onNavigate: () => void }) {
  const parts = text.split(/(@\w+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^@\w+$/.test(part) ? (
          <Link
            key={i}
            href={`/profile/${part.slice(1)}`}
            onClick={onNavigate}
            className="text-accent font-medium hover:underline"
          >
            {part}
          </Link>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

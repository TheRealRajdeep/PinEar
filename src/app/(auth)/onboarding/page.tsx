"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useState, useCallback, useEffect } from "react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Tick02Icon,
  Loading03Icon,
  SparklesIcon,
  PencilEdit01Icon,
} from "@hugeicons/core-free-icons";
import { useMutation } from "@tanstack/react-query";
import { useHaptics } from "@/hooks/useHaptics";

export default function OnboardingPage() {
  const { data: session, update } = useSession();
  const router = useRouter();
  const { success, error: hapticError } = useHaptics();
  const [username, setUsername] = useState(session?.user?.username || "");
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (session?.user?.username && !username) {
      setUsername(session.user.username);
    }
  }, [session?.user?.username]);

  const saveUsername = useMutation({
    mutationFn: async (newUsername: string) => {
      const res = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: newUsername }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update username");
      }
      return res.json();
    },
    onSuccess: async () => {
      success();
      await update();
      router.push("/feed");
    },
    onError: (err: Error) => {
      hapticError();
      setError(err.message);
    },
  });

  const handleContinue = useCallback(() => {
    setError("");
    if (isEditing && username !== session?.user?.username) {
      saveUsername.mutate(username);
    } else {
      router.push("/feed");
    }
  }, [isEditing, username, session, saveUsername, router]);

  const validateUsername = (value: string) => {
    if (value.length < 3) return "Too short (min 3 characters)";
    if (value.length > 20) return "Too long (max 20 characters)";
    if (!/^[a-zA-Z0-9_]+$/.test(value))
      return "Only letters, numbers, and underscores";
    return "";
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-black to-pink-900/20" />

      <motion.div
        className="relative z-10 w-full max-w-sm mx-4"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="text-center mb-8">
          <motion.div
            className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-success/10 border border-success/20 mb-5"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 15 }}
          >
            <HugeiconsIcon icon={SparklesIcon} size={28} className="text-success" />
          </motion.div>

          <h1 className="text-2xl font-bold tracking-tight mb-1">
            Welcome to MusicClips
          </h1>
          <p className="text-muted text-sm">
            We&apos;ve generated a username for you
          </p>
        </div>

        <motion.div
          className="bg-surface/80 backdrop-blur-xl border border-border rounded-2xl p-6"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <label className="text-xs font-medium text-muted uppercase tracking-wider mb-2 block">
            Your username
          </label>

          <div className="relative">
            {isEditing ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <div className="flex items-center gap-1 bg-background border border-accent/50 rounded-xl px-4 py-3">
                  <span className="text-muted">@</span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      const err = validateUsername(e.target.value);
                      setError(err);
                    }}
                    className="flex-1 bg-transparent outline-none text-foreground"
                    autoFocus
                    maxLength={20}
                  />
                </div>
                {error && (
                  <motion.p
                    className="text-danger text-xs mt-2"
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    {error}
                  </motion.p>
                )}
              </motion.div>
            ) : (
              <div className="flex items-center justify-between bg-background border border-border rounded-xl px-4 py-3">
                <div className="flex items-center gap-1">
                  <span className="text-muted">@</span>
                  <span className="font-medium">
                    {session?.user?.username || "loading..."}
                  </span>
                </div>
                <button
                  onClick={() => {
                    setIsEditing(true);
                    setUsername(session?.user?.username || "");
                  }}
                  className="p-1.5 rounded-lg hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <HugeiconsIcon icon={PencilEdit01Icon} size={16} className="text-muted" />
                </button>
              </div>
            )}
          </div>

          <p className="text-xs text-muted mt-3">
            This is how others will find and tag you. You can change it later in
            settings.
          </p>

          <button
            onClick={handleContinue}
            disabled={saveUsername.isPending || !!validateUsername(username)}
            className="w-full mt-6 flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover
              disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-3 px-4 rounded-xl
              active:scale-[0.98] transition-all duration-150 cursor-pointer"
          >
            {saveUsername.isPending ? (
              <HugeiconsIcon icon={Loading03Icon} size={16} className="animate-spin" />
            ) : (
              <HugeiconsIcon icon={Tick02Icon} size={16} />
            )}
            {saveUsername.isPending ? "Saving..." : "Let's go"}
          </button>
        </motion.div>

        <div className="flex justify-center mt-6 gap-1.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className={`h-1 rounded-full transition-all ${
                i === 0 ? "w-6 bg-accent" : "w-1.5 bg-border"
              }`}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
}

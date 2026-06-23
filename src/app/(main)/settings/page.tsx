"use client";

import { useSession, signOut } from "next-auth/react";
import { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import { Logout01Icon, Loading03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useHaptics } from "@/hooks/useHaptics";

export default function SettingsPage() {
  const { data: session, update } = useSession();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const { success, error: hapticError, tap } = useHaptics();

  const { data: user } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const res = await fetch("/api/users/me");
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const [form, setForm] = useState({
    username: "",
    displayName: "",
    bio: "",
    isPrivate: false,
  });

  const formInitialized = useRef(false);
  useEffect(() => {
    if (user?.username && !formInitialized.current) {
      formInitialized.current = true;
      setForm({
        username: user.username,
        displayName: user.displayName || "",
        bio: user.bio || "",
        isPrivate: user.isPrivate,
      });
    }
  }, [user]);

  const saveProfile = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error);
      }
      return res.json();
    },
    onSuccess: async () => {
      success();
      await update();
      queryClient.invalidateQueries({ queryKey: ["me"] });
      queryClient.invalidateQueries({ queryKey: ["user"] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    },
    onError: () => {
      hapticError();
    },
  });

  return (
    <div>
      <motion.h1
        className="text-xl font-bold mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        Settings
      </motion.h1>

      <motion.div
        className="space-y-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="bg-surface border border-border rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-muted uppercase tracking-wider">
            Profile
          </h2>

          <div>
            <label className="text-xs text-muted mb-1 block">Username</label>
            <div className="flex items-center gap-1 bg-background border border-border rounded-xl px-4 py-2.5 focus-within:border-accent/50 transition-colors">
              <span className="text-muted text-sm">@</span>
              <input
                type="text"
                value={form.username}
                onChange={(e) =>
                  setForm((f) => ({ ...f, username: e.target.value }))
                }
                className="flex-1 bg-transparent outline-none text-sm"
                maxLength={20}
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">
              Display name
            </label>
            <input
              type="text"
              value={form.displayName}
              onChange={(e) =>
                setForm((f) => ({ ...f, displayName: e.target.value }))
              }
              placeholder="How you want to be called"
              className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent/50 transition-colors placeholder:text-muted/50"
              maxLength={50}
            />
          </div>

          <div>
            <label className="text-xs text-muted mb-1 block">Bio</label>
            <textarea
              value={form.bio}
              onChange={(e) =>
                setForm((f) => ({ ...f, bio: e.target.value }))
              }
              placeholder="Tell the world about your music taste"
              rows={3}
              className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent/50 transition-colors resize-none placeholder:text-muted/50"
              maxLength={160}
            />
            <p className="text-xs text-muted text-right mt-1">
              {form.bio.length}/160
            </p>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Private profile</p>
              <p className="text-xs text-muted">
                Only followers can see your clips
              </p>
            </div>
            <button
              onClick={() => {
                tap();
                setForm((f) => ({ ...f, isPrivate: !f.isPrivate }));
              }}
              className={`w-11 h-6 rounded-full transition-colors cursor-pointer ${
                form.isPrivate ? "bg-accent" : "bg-border"
              }`}
            >
              <motion.div
                className="w-5 h-5 bg-white rounded-full shadow-sm"
                animate={{ x: form.isPrivate ? 22 : 2 }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
              />
            </button>
          </div>
        </div>

        <button
          onClick={() => saveProfile.mutate()}
          disabled={saveProfile.isPending}
          className="w-full flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover
            disabled:opacity-50 text-white font-medium py-3 px-4 rounded-xl
            active:scale-[0.98] transition-all duration-150 cursor-pointer"
        >
          {saveProfile.isPending ? (
            <HugeiconsIcon icon={Loading03Icon} size={16} className="animate-spin" />
          ) : saved ? (
            <HugeiconsIcon icon={Tick02Icon} size={16} />
          ) : null}
          {saveProfile.isPending ? "Saving..." : saved ? "Saved!" : "Save changes"}
        </button>

        {saveProfile.isError && (
          <p className="text-danger text-xs text-center">
            {saveProfile.error.message}
          </p>
        )}

        <div className="pt-4 border-t border-border">
          <button
            onClick={() => { tap(); signOut({ callbackUrl: "/signin" }); }}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl
              text-danger hover:bg-danger/10 transition-colors text-sm font-medium cursor-pointer"
          >
            <HugeiconsIcon icon={Logout01Icon} size={18} />
            Sign out
          </button>
        </div>
      </motion.div>
    </div>
  );
}

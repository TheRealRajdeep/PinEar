"use client";

import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { MusicNote02Icon } from "@hugeicons/core-free-icons";

export default function FeedPage() {
  const { data: session } = useSession();

  return (
    <div>
      <motion.div
        className="flex items-center justify-between mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-xl font-bold">Feed</h1>
      </motion.div>

      <motion.div
        className="flex flex-col items-center justify-center py-20 text-center"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
          <HugeiconsIcon icon={MusicNote02Icon} size={32} className="text-accent" />
        </div>
        <h2 className="text-lg font-semibold mb-1">Your feed is empty</h2>
        <p className="text-muted text-sm max-w-xs">
          {session?.user
            ? "Follow other users or create your first clip to get started."
            : "Sign in to see clips from people you follow."}
        </p>
      </motion.div>
    </div>
  );
}

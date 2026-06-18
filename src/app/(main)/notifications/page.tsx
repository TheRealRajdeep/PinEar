"use client";

import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { Notification02Icon } from "@hugeicons/core-free-icons";

export default function NotificationsPage() {
  return (
    <div>
      <motion.h1
        className="text-xl font-bold mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        Notifications
      </motion.h1>

      <motion.div
        className="flex flex-col items-center justify-center py-20 text-center"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
          <HugeiconsIcon icon={Notification02Icon} size={32} className="text-accent" />
        </div>
        <h2 className="text-lg font-semibold mb-1">No notifications yet</h2>
        <p className="text-muted text-sm max-w-xs">
          When someone likes, comments, or reposts your clips, you&apos;ll see it here.
        </p>
      </motion.div>
    </div>
  );
}

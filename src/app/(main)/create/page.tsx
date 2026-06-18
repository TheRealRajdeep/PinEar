"use client";

import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { PlusSignCircleIcon } from "@hugeicons/core-free-icons";

export default function CreatePage() {
  return (
    <div>
      <motion.h1
        className="text-xl font-bold mb-6"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        Create Clip
      </motion.h1>

      <motion.div
        className="flex flex-col items-center justify-center py-20 text-center"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center mb-4">
          <HugeiconsIcon icon={PlusSignCircleIcon} size={32} className="text-accent" />
        </div>
        <h2 className="text-lg font-semibold mb-1">Share a song clip</h2>
        <p className="text-muted text-sm max-w-xs">
          Search for a song, pick your favorite part, and share it with the world. Coming in Phase 2.
        </p>
      </motion.div>
    </div>
  );
}

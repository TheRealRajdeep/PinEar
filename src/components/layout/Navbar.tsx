"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { MusicNote01Icon, SearchIcon } from "@hugeicons/core-free-icons";

export function Navbar() {
  return (
    <header className="lg:hidden sticky top-0 z-50 bg-surface/80 backdrop-blur-xl border-b border-border">
      <div className="flex items-center justify-between px-4 h-14">
        <Link href="/feed" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-accent/10 border border-accent/20 flex items-center justify-center">
            <HugeiconsIcon icon={MusicNote01Icon} size={18} className="text-accent" />
          </div>
          <span className="text-base font-bold tracking-tight">MusicClips</span>
        </Link>

        <Link
          href="/explore"
          className="p-2 rounded-xl hover:bg-surface-hover transition-colors"
        >
          <HugeiconsIcon icon={SearchIcon} size={20} className="text-muted" />
        </Link>
      </div>
    </header>
  );
}

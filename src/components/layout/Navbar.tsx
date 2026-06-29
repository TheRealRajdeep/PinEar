"use client";

import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import { SearchIcon } from "@hugeicons/core-free-icons";
import Image from "next/image";

export function Navbar() {
  return (
    <header className="lg:hidden sticky top-0 z-50 bg-surface/80 backdrop-blur-xl border-b border-border">
      <div className="flex items-center justify-between px-4 h-14">
        <Link href="/feed" className="flex items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="PinEar"
            width={32}
            height={32}
            className="rounded-lg"
          />
          <span className="text-base font-bold tracking-tight" style={{
            backgroundImage: "linear-gradient(to top, rgba(139, 92, 246, 0.35) 35%, transparent 35%)",
          }}>
            PinEar
          </span>
        </Link>

        <Link
          href="/search"
          className="p-2 rounded-xl hover:bg-surface-hover transition-colors"
        >
          <HugeiconsIcon icon={SearchIcon} size={20} className="text-muted" />
        </Link>
      </div>
    </header>
  );
}

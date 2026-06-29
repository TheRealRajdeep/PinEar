"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import { NAV_ITEMS } from "@/lib/constants";
import { useHaptics } from "@/hooks/useHaptics";
import { useUnreadCount } from "@/hooks/useUnreadCount";

export function Sidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { tap } = useHaptics();
  const unreadCount = useUnreadCount();

  return (
    <aside className="hidden lg:flex flex-col w-64 h-screen sticky top-0 border-r border-border bg-surface/50 backdrop-blur-xl">
      <div className="p-6">
        <Link href="/feed" className="flex items-center gap-3 group">
          <Image
            src="/logo.png"
            alt="PinEar"
            width={36}
            height={36}
            className="rounded-xl"
          />
          <span className="text-lg font-bold tracking-tight" style={{
            backgroundImage: "linear-gradient(to top, rgba(139, 92, 246, 0.35) 35%, transparent 35%)",
          }}>
            PinEar
          </span>
        </Link>
      </div>

      <nav className="flex-1 px-3">
        {NAV_ITEMS.map((item) => {
          const href =
            item.label === "Profile"
              ? session?.user?.username
                ? `/profile/${session.user.username}`
                : "/feed"
              : item.href;
          const isActive = item.label === "Profile"
            ? session?.user?.username
              ? pathname === `/profile/${session.user.username}`
              : false
            : pathname === href || pathname.startsWith(href + "/");

          return (
            <Link key={item.label} href={href} onClick={tap}>
              <motion.div
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl mb-1 transition-colors relative ${
                  isActive
                    ? "text-foreground"
                    : "text-muted hover:text-foreground hover:bg-surface-hover"
                }`}
                whileTap={{ scale: 0.98 }}
              >
                {isActive && (
                  <motion.div
                    className="absolute inset-0 bg-accent/10 rounded-xl"
                    layoutId="sidebar-active"
                    transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  />
                )}
                <HugeiconsIcon
                  icon={item.icon}
                  size={20}
                  className={`relative z-10 ${isActive ? "text-accent" : ""}`}
                />
                <span className="text-sm font-medium relative z-10">
                  {item.label}
                </span>
                {item.label === "Notifications" && unreadCount > 0 && (
                  <span className="relative z-10 ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </motion.div>
            </Link>
          );
        })}
      </nav>

      {session?.user && (
        <div className="p-4 mx-3 mb-3 rounded-xl bg-surface border border-border">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-xs font-bold text-accent">
              {session.user.name?.[0]?.toUpperCase() || "?"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">
                {session.user.name}
              </p>
              <p className="text-xs text-muted truncate">
                @{session.user.username}
              </p>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

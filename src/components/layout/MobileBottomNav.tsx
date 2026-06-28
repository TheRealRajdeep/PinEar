"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import { NAV_ITEMS } from "@/lib/constants";
import { useHaptics } from "@/hooks/useHaptics";
import { useUnreadCount } from "@/hooks/useUnreadCount";

export function MobileBottomNav() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { tap } = useHaptics();
  const unreadCount = useUnreadCount();

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-surface/80 backdrop-blur-xl border-t border-border">
      <div className="flex items-center justify-around px-2 py-2 pb-[env(safe-area-inset-bottom,8px)]">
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
            <Link key={item.label} href={href} className="relative" onClick={tap}>
              <motion.div
                className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-colors ${
                  isActive ? "text-accent" : "text-muted"
                }`}
                whileTap={{ scale: 0.9 }}
              >
                <div className="relative">
                  <HugeiconsIcon icon={item.icon} size={22} />
                  {item.label === "Notifications" && unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-accent text-white text-[9px] font-bold flex items-center justify-center">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-medium">{item.label}</span>
                {isActive && (
                  <motion.div
                    className="absolute -top-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-accent"
                    layoutId="mobile-nav-dot"
                    transition={{ type: "spring", stiffness: 300, damping: 30 }}
                  />
                )}
              </motion.div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

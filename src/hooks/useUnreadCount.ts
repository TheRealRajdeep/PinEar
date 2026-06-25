"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";

export function useUnreadCount() {
  const { data: session } = useSession();

  const { data } = useQuery<{ count: number }>({
    queryKey: ["unread-count"],
    queryFn: async () => {
      const res = await fetch("/api/notifications/unread");
      if (!res.ok) return { count: 0 };
      return res.json();
    },
    enabled: !!session?.user,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  return data?.count ?? 0;
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { getSidebarNotifications } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { useRealtimeStore } from "@/lib/realtime-store";

export const SIDEBAR_NOTIFICATIONS_QUERY_KEY = ["sidebar-notifications"] as const;

export function useSidebarNotifications() {
  const userId = useAuthStore((s) => s.user?.id);
  const realtimeStatus = useRealtimeStore((s) => s.status);

  return useQuery({
    queryKey: [...SIDEBAR_NOTIFICATIONS_QUERY_KEY, userId],
    enabled: !!userId,
    queryFn: getSidebarNotifications,
    // وقتی سوکت زنده وصل است، رویدادها فوری invalidate می‌کنند و polling پس‌زمینه سبک‌تر می‌شود.
    refetchInterval: realtimeStatus === "up" ? 120_000 : 30_000,
    staleTime: 15_000,
    retry: false,
  });
}

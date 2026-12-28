import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NotificationResponse } from "expo-notifications";
import type { NotificationTarget } from "@smarthost/shared";
import { mutations } from "@smarthost/api-client";
import { notificationHref } from "@/lib/notification-href";
import { isPushAvailable, isPushOn, loadNotifications, refreshPushToken, turnPushOff, turnPushOn } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

const KEY = ["push-on"];

export function usePushSetting() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: isPushOn, enabled: isPushAvailable });
  const change = useMutation({
    mutationFn: async (on: boolean) => (on ? turnPushOn() : turnPushOff()),
    onSettled: () => void qc.invalidateQueries({ queryKey: KEY }),
  });
  return { available: isPushAvailable, on: query.data ?? false, loading: query.isPending, change };
}

/** While signed in: keeps the token fresh, shows pushes that arrive with the app open, opens the right screen on a tap. */
export function usePushNotifications() {
  const { status, user } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const userId = status === "signedIn" ? user?.id : undefined;

  useEffect(() => {
    if (!isPushAvailable || !userId) return;
    let stop: (() => void)[] = [];
    let cancelled = false;
    void (async () => {
      const Notifications = await loadNotifications();
      if (cancelled) return;
      Notifications.setNotificationHandler({
        handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
      });
      const refetch = () => void qc.invalidateQueries({ queryKey: ["tenant", userId] });
      const open = (response: NotificationResponse) => {
        // handled once: the same tap must not open the screen again at the next start
        Notifications.clearLastNotificationResponse();
        refetch();
        const data = response.notification.request.content.data as Partial<NotificationTarget> & { notificationId?: string };
        router.push(notificationHref(data.screen ? { screen: data.screen, id: data.id ?? null } : null) ?? "/notifications");
        if (data.notificationId && supabase) void mutations.markNotificationRead(supabase, data.notificationId).then(refetch, () => undefined);
      };
      const received = Notifications.addNotificationReceivedListener(refetch);
      const tapped = Notifications.addNotificationResponseReceivedListener(open);
      stop = [() => received.remove(), () => tapped.remove()];
      const opened = Notifications.getLastNotificationResponse(); // the tap that started the app
      if (opened) open(opened);
      await refreshPushToken();
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      stop.forEach((f) => f());
    };
  }, [userId, router, qc]);
}

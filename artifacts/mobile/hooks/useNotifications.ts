import { useMemo } from 'react';

import { useAppStore, type AppNotification } from '@/stores/appStore';

export type { AppNotification, NotificationKind } from '@/stores/appStore';

/**
 * The notification inbox, newest first. Backed by device storage until the
 * backend exposes a notifications API; screens should only depend on this hook.
 */
export function useNotifications() {
  const notifications = useAppStore((state) => state.notifications);
  const setNotificationRead = useAppStore((state) => state.setNotificationRead);
  const markAllRead = useAppStore((state) => state.markAllNotificationsRead);

  const items = useMemo(
    () => [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notifications],
  );
  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  return {
    items,
    unreadCount,
    markRead: (notification: AppNotification) => setNotificationRead(notification.id, true),
    markUnread: (notification: AppNotification) => setNotificationRead(notification.id, false),
    markAllRead,
  };
}

/** Badge count only, for headers that should not re-render on every inbox change. */
export function useUnreadNotificationCount() {
  return useAppStore((state) => state.notifications.filter((n) => !n.read).length);
}

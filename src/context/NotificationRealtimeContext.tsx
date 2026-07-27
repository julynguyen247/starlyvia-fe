import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { notificationService } from '../services/notificationService';
import type { Notification } from '../types/api';
import { useAuth } from './AuthContext';

type LatestNotification = {
  notification: Notification;
  sequence: number;
};

type NotificationRealtimeContextValue = {
  latestNotification: LatestNotification | null;
  markAllReadLocally: () => void;
  markOneReadLocally: () => void;
  refreshUnreadCount: () => Promise<void>;
  unreadCount: number;
};

const NotificationRealtimeContext = createContext<NotificationRealtimeContextValue | null>(null);

export function NotificationRealtimeProvider({ children }: PropsWithChildren) {
  const { token } = useAuth();
  const [latestNotification, setLatestNotification] = useState<LatestNotification | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const unreadRequestGeneration = useRef(0);

  const refreshUnreadCount = useCallback(async () => {
    const generation = ++unreadRequestGeneration.current;
    if (!token) {
      if (generation === unreadRequestGeneration.current) setUnreadCount(0);
      return;
    }
    const result = await notificationService.unreadCount();
    if (generation === unreadRequestGeneration.current) setUnreadCount(result.count);
  }, [token]);

  const markAllReadLocally = useCallback(() => {
    unreadRequestGeneration.current += 1;
    setUnreadCount(0);
  }, []);

  const markOneReadLocally = useCallback(() => {
    unreadRequestGeneration.current += 1;
    setUnreadCount((current) => Math.max(0, current - 1));
  }, []);

  useEffect(() => {
    if (!token) {
      setLatestNotification(null);
      setUnreadCount(0);
      return undefined;
    }

    void refreshUnreadCount().catch(() => undefined);
    return notificationService.connectRealtime(token, {
      onConnected: () => {
        void refreshUnreadCount().catch(() => undefined);
      },
      onNotification: (notification) => {
        unreadRequestGeneration.current += 1;
        setLatestNotification((current) => ({
          notification,
          sequence: (current?.sequence ?? 0) + 1,
        }));
        setUnreadCount((current) => current + 1);
        void refreshUnreadCount().catch(() => undefined);
      },
    });
  }, [refreshUnreadCount, token]);

  const value = useMemo<NotificationRealtimeContextValue>(() => ({
    latestNotification,
    markAllReadLocally,
    markOneReadLocally,
    refreshUnreadCount,
    unreadCount,
  }), [latestNotification, markAllReadLocally, markOneReadLocally, refreshUnreadCount, unreadCount]);

  return (
    <NotificationRealtimeContext.Provider value={value}>
      {children}
    </NotificationRealtimeContext.Provider>
  );
}

export function useNotificationRealtime(): NotificationRealtimeContextValue {
  const value = useContext(NotificationRealtimeContext);
  if (!value) {
    throw new Error('useNotificationRealtime must be used inside NotificationRealtimeProvider');
  }
  return value;
}

import { Platform } from 'react-native';

import type { Notification, NotificationRealtimeMessage, Page } from '../types/api';
import { API_BASE_URL, queryString, request } from './apiClient';

type NativeWebSocketConstructor = new (
  url: string,
  protocols?: string | string[],
  options?: { headers?: Record<string, string> },
) => WebSocket;

type RealtimeCallbacks = {
  onConnected: () => void;
  onNotification: (notification: Notification) => void;
};

const WS_RECONNECT_MAX_DELAY_MS = 30_000;

function websocketUrl(): string {
  return `${API_BASE_URL.replace(/^http/, 'ws')}/api/v1/notifications/ws`;
}

function parseRealtimeMessage(data: unknown): NotificationRealtimeMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const value = JSON.parse(data) as Partial<NotificationRealtimeMessage>;
    if (
      value.type !== 'NOTIFICATION_CREATED'
      || typeof value.notification !== 'object'
      || value.notification === null
      || typeof value.notification.id !== 'string'
    ) {
      return null;
    }
    return value as NotificationRealtimeMessage;
  } catch {
    return null;
  }
}

export const notificationService = {
  list(page = 0, size = 20) {
    return request<Page<Notification>>(
      `/api/v1/notifications${queryString({ page, size })}`,
    );
  },
  unreadCount() {
    return request<{ count: number }>('/api/v1/notifications/unread-count');
  },
  markRead(id: string) {
    return request<Notification>(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
  },
  markAllRead() {
    return request<Notification[]>('/api/v1/notifications/read-all', { method: 'PATCH' });
  },
  delete(id: string) {
    return request<void>(`/api/v1/notifications/${id}`, { method: 'DELETE' });
  },
  connectRealtime(token: string, callbacks: RealtimeCallbacks) {
    if (Platform.OS === 'web') return () => undefined;

    let disposed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let socket: WebSocket | null = null;
    const NativeWebSocket = WebSocket as unknown as NativeWebSocketConstructor;

    const connect = () => {
      if (disposed) return;
      const nextSocket = new NativeWebSocket(websocketUrl(), [], {
        headers: { Authorization: `Bearer ${token}` },
      });
      socket = nextSocket;
      nextSocket.onopen = () => {
        reconnectAttempt = 0;
        callbacks.onConnected();
      };
      nextSocket.onmessage = (event) => {
        const message = parseRealtimeMessage(event.data);
        if (message) callbacks.onNotification(message.notification);
      };
      nextSocket.onerror = () => {
        nextSocket.close();
      };
      nextSocket.onclose = () => {
        if (socket === nextSocket) socket = null;
        if (disposed) return;
        const delay = Math.min(1_000 * (2 ** reconnectAttempt), WS_RECONNECT_MAX_DELAY_MS);
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      }
      socket = null;
    };
  },
};

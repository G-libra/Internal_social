import { io, type Socket } from 'socket.io-client';
import type { QueryClient } from '@tanstack/react-query';
import { getToken, refreshSession } from './api';
import { useUi } from '@/stores/ui';
import type { Message, Notification } from './types';

let socket: Socket | null = null;
export const getSocket = () => socket;

/** One socket per session. The token callback runs on every (re)connect so a rotated access token is always used. */
export function connectSocket(qc: QueryClient): Socket {
  if (socket) return socket;
  const s = io({ path: '/socket.io', auth: (cb) => cb({ token: getToken() }), transports: ['websocket', 'polling'], reconnectionDelayMax: 10_000 });
  socket = s;

  s.on('notification:new', ({ notification, unreadCount }: { notification: Notification; unreadCount: number }) => {
    qc.setQueryData(['unread'], { unreadCount });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    useUi.getState().push('info', 'Bạn có thông báo mới');
    void notification;
  });
  s.on('notification:refresh', () => { void qc.invalidateQueries({ queryKey: ['unread'] }); void qc.invalidateQueries({ queryKey: ['notifications'] }); });
  s.on('message:new', (m: Message) => {
    void qc.invalidateQueries({ queryKey: ['conversations'] });
    void qc.invalidateQueries({ queryKey: ['messages', m.conversationId] });
    useUi.getState().setTyping(m.conversationId, m.sender.id, false);
  });
  s.on('message:seen', (p: { conversationId: string }) => { void qc.invalidateQueries({ queryKey: ['conversations'] }); void qc.invalidateQueries({ queryKey: ['messages', p.conversationId] }); });
  s.on('message:deleted', (p: { conversationId: string }) => void qc.invalidateQueries({ queryKey: ['messages', p.conversationId] }));
  s.on('conversation:removed', () => void qc.invalidateQueries({ queryKey: ['conversations'] }));
  s.on('news:new', () => void qc.invalidateQueries({ queryKey: ['news'] }));
  s.on('presence:update', (p: { userId: string; online: boolean }) => useUi.getState().setOnline(p.userId, p.online));
  s.on('typing:update', (p: { conversationId: string; userId: string; typing: boolean }) => useUi.getState().setTyping(p.conversationId, p.userId, p.typing));
  // server closed us (expired token): refresh, then reconnect with the new token
  s.on('disconnect', (reason) => { if (reason === 'io server disconnect') void refreshSession().then((ok) => ok && s.connect()); });
  const ping = setInterval(() => s.connected && s.emit('presence:ping'), 30_000);
  s.on('close', () => clearInterval(ping));
  return s;
}

export function disconnectSocket(): void { socket?.disconnect(); socket = null; }

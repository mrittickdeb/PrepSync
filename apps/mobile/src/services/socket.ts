import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL, getAccessToken } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket {
  const token = getAccessToken();
  if (!socket) {
    socket = io(API_BASE_URL, {
      autoConnect: false,
      auth: token ? { token } : undefined,
      transports: ['websocket', 'polling'],
    });
  }
  return socket;
}

export function connectSocket(): Socket {
  const s = getSocket();
  const token = getAccessToken();
  if (token) {
    s.auth = { token };
  }
  if (!s.connected) {
    s.connect();
  }
  return s;
}

export function disconnectSocket(): void {
  if (socket?.connected) {
    socket.disconnect();
  }
}

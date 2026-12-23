import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getDb, pushNotification, saveDb } from '../db/store.ts';
import type { ChatMessage } from '../types.ts';
import { createId, verifyAccessToken } from '../utils/crypto.ts';

interface ClientSocket extends WebSocket {
  userId?: string;
  userName?: string;
  roomId?: string;
}

const activeSockets = new Set<ClientSocket>();
const onlineUsers = new Map<string, number>();

function broadcastPresence() {
  const userIds = Array.from(onlineUsers.keys());
  const payload = JSON.stringify({ type: 'presence:update', onlineUserIds: userIds });
  for (const ws of activeSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

export function getOnlineUserIds(): string[] {
  return Array.from(onlineUsers.keys());
}

export function broadcastToRoom(roomId: string, event: unknown): void {
  const payload = JSON.stringify(event);
  for (const ws of activeSockets) {
    if (ws.readyState === WebSocket.OPEN && ws.roomId === roomId) {
      ws.send(payload);
    }
  }
}

export function attachChatWebSocket(server: HttpServer): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (rawWs: WebSocket, req) => {
    const ws = rawWs as ClientSocket;
    activeSockets.add(ws);

    // Optional initial token via query string
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      if (token) {
        const verified = verifyAccessToken(token);
        if (verified) {
          const user = getDb().users.find((u) => u.id === verified.sub && !u.isSuspended);
          if (user) {
            ws.userId = user.id;
            ws.userName = user.fullName;
            onlineUsers.set(user.id, (onlineUsers.get(user.id) || 0) + 1);
            ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
            broadcastPresence();
          }
        }
      }
    } catch {
      // Ignore malformed query string
    }

    ws.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(String(rawData)) as Record<string, unknown>;
        const db = getDb();

        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const verified = verifyAccessToken(msg.token);
          if (!verified) {
            ws.send(JSON.stringify({ type: 'error', message: 'Unauthorized' }));
            return;
          }
          const user = db.users.find((u) => u.id === verified.sub && !u.isSuspended);
          if (!user) return;
          if (!ws.userId) {
            onlineUsers.set(user.id, (onlineUsers.get(user.id) || 0) + 1);
          }
          ws.userId = user.id;
          ws.userName = user.fullName;
          ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id }));
          broadcastPresence();
          return;
        }

        if (!ws.userId || !ws.userName) {
          ws.send(JSON.stringify({ type: 'error', message: 'Authenticate first' }));
          return;
        }

        if (msg.type === 'room:join' && typeof msg.chatId === 'string') {
          const chat = db.chats.find(
            (c) => c.id === msg.chatId && c.participantIds.includes(ws.userId!)
          );
          if (!chat) {
            ws.send(JSON.stringify({ type: 'error', message: 'Chat room not accessible' }));
            return;
          }
          ws.roomId = chat.id;
          const messages = db.chatMessages.filter((m) => m.chatId === chat.id);
          ws.send(JSON.stringify({ type: 'room:history', chatId: chat.id, messages }));
          return;
        }

        if (msg.type === 'chat:send' && typeof msg.chatId === 'string' && typeof msg.text === 'string') {
          const text = msg.text.trim().slice(0, 2000);
          if (!text) return;
          const chat = db.chats.find(
            (c) => c.id === msg.chatId && c.participantIds.includes(ws.userId!)
          );
          if (!chat) return;

          const clientMsgId = typeof msg.clientId === 'string' ? msg.clientId : createId('cm');
          // Idempotency guard
          const exists = db.chatMessages.some((m) => m.id === clientMsgId);
          if (exists) return;

          const record: ChatMessage = {
            id: clientMsgId,
            chatId: chat.id,
            senderId: ws.userId,
            senderName: ws.userName,
            text,
            readBy: [ws.userId],
            createdAt: new Date().toISOString(),
          };
          db.chatMessages.push(record);
          chat.updatedAt = record.createdAt;

          for (const pid of chat.participantIds) {
            if (pid !== ws.userId) {
              pushNotification(pid, `Yangi xabar: ${ws.userName}`, text.slice(0, 90), 'mentor', 'mentors');
            }
          }
          await saveDb();
          broadcastToRoom(chat.id, { type: 'chat:message', message: record });
          return;
        }

        if (msg.type === 'chat:read' && typeof msg.chatId === 'string') {
          const chat = db.chats.find(
            (c) => c.id === msg.chatId && c.participantIds.includes(ws.userId!)
          );
          if (!chat) return;
          let changed = false;
          for (const m of db.chatMessages) {
            if (m.chatId === chat.id && !m.readBy.includes(ws.userId)) {
              m.readBy.push(ws.userId);
              changed = true;
            }
          }
          if (changed) {
            await saveDb();
            broadcastToRoom(chat.id, { type: 'chat:read', chatId: chat.id, userId: ws.userId });
          }
          return;
        }

        if (msg.type === 'chat:typing' && typeof msg.chatId === 'string') {
          broadcastToRoom(msg.chatId, {
            type: 'chat:typing',
            chatId: msg.chatId,
            userId: ws.userId,
            userName: ws.userName,
          });
        }
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid WebSocket payload' }));
      }
    });

    ws.on('close', () => {
      activeSockets.delete(ws);
      if (ws.userId) {
        const count = (onlineUsers.get(ws.userId) || 1) - 1;
        if (count <= 0) onlineUsers.delete(ws.userId);
        else onlineUsers.set(ws.userId, count);
        broadcastPresence();
      }
    });
  });
}

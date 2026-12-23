// Access tokens are kept strictly in JavaScript memory (never in localStorage/sessionStorage).
let memoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'EduCore');
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  let res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  // Automatically attempt one silent refresh if access token expired
  if (res.status === 401 && path !== '/api/auth/refresh' && path !== '/api/auth/login') {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
      res = await fetch(path, { ...options, headers, credentials: 'include' });
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = (data && (data.error || data.message)) || `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export async function tryRefreshSession(): Promise<{ accessToken: string; user: unknown; profile: unknown } | null> {
  try {
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'EduCore' },
    });
    if (!res.ok) {
      memoryAccessToken = null;
      return null;
    }
    const data = await res.json();
    if (data?.accessToken) {
      memoryAccessToken = data.accessToken;
      return data;
    }
    return null;
  } catch {
    return null;
  }
}

export async function streamAIChat(
  payload: Record<string, unknown>,
  handlers: {
    onMeta?: (meta: { conversationId: string; conversation: unknown; remaining: number; limit: number }) => void;
    onDelta?: (text: string) => void;
    onDone?: (done: { message: unknown; model: string; latencyMs: number; xp?: { awarded: boolean; newXp: number; unlockedAchievements: string[] } }) => void;
    onError?: (err: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const doFetch = () => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'EduCore',
    };
    if (memoryAccessToken) headers.Authorization = `Bearer ${memoryAccessToken}`;
    return fetch('/api/ai/chat', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(payload),
      signal,
    });
  };

  let res: Response;
  try {
    res = await doFetch();
    if (res.status === 401) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        res = await doFetch();
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    handlers.onError?.('Tarmoq xatosi. Internet aloqasini tekshirib qayta urining.');
    return;
  }

  if (!res.ok) {
    let msg = `AI so‘rovida xatolik (${res.status})`;
    try {
      const errData = await res.json();
      if (errData?.error) msg = errData.error;
    } catch {
      // ignore
    }
    handlers.onError?.(msg);
    return;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    handlers.onError?.('Oqimli javob o‘qib bo‘lmadi.');
    return;
  }
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedDone = false;
  let receivedError = false;

  const dispatchChunk = (part: string) => {
    const lines = part.split('\n');
    let eventName = 'message';
    let dataStr = '';
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
    }
    if (!dataStr) return;
    try {
      const parsed = JSON.parse(dataStr);
      if (eventName === 'meta') handlers.onMeta?.(parsed);
      else if (eventName === 'delta' && parsed.text) handlers.onDelta?.(parsed.text);
      else if (eventName === 'done') {
        receivedDone = true;
        handlers.onDone?.(parsed);
      } else if (eventName === 'error') {
        receivedError = true;
        handlers.onError?.(parsed.error || 'AI xatosi');
      }
    } catch {
      // ignore partial chunk
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() || '';
      for (const part of parts) {
        if (part.trim()) dispatchChunk(part);
      }
    }
    if (buffer.trim()) {
      dispatchChunk(buffer);
    }
    if (!receivedDone && !receivedError && !signal?.aborted) {
      handlers.onError?.('Aloqa uzildi. Iltimos, qayta urinib ko‘ring.');
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    if (!receivedError) {
      handlers.onError?.('Javob olishda uzilish yuz berdi. Qayta urining.');
    }
  }
}

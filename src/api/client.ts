// Access tokens are kept strictly in JavaScript memory (never in localStorage/sessionStorage).
let memoryAccessToken: string | null = null;
let refreshPromise: Promise<RefreshResult | null> | null = null;
let tokenRecoveryHandler: (() => Promise<RefreshResult | null>) | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export interface RefreshResult {
  accessToken: string;
  user: unknown;
  profile: unknown;
}

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function registerAuthHandlers(handlers: {
  onRecoverToken?: () => Promise<RefreshResult | null>;
  onSessionExpired?: () => void;
}): void {
  tokenRecoveryHandler = handlers.onRecoverToken || null;
  sessionExpiredHandler = handlers.onSessionExpired || null;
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

  // Automatically attempt one silent refresh if access token expired or missing
  const isAuthBypass =
    path === '/api/auth/refresh' ||
    path === '/api/auth/login' ||
    path === '/api/auth/register' ||
    path === '/api/auth/google';
  const hadToken = Boolean(memoryAccessToken);
  let retried = false;
  if (res.status === 401 && !isAuthBypass) {
    const refreshed = await tryRefreshSession();
    if (refreshed?.accessToken) {
      retried = true;
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
      res = await fetch(path, { ...options, headers, credentials: 'include' });
    } else if (hadToken && !memoryAccessToken) {
      sessionExpiredHandler?.();
    }
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message = (data && (data.error || data.message)) || `Request failed (${res.status})`;
    if (res.status === 401 && !isAuthBypass && retried) {
      memoryAccessToken = null;
      sessionExpiredHandler?.();
    }
    throw new ApiError(message, res.status);
  }
  return data as T;
}

export async function apiFetchBlob(
  path: string,
  options: RequestInit = {}
): Promise<{ blob: Blob; filename: string }> {
  const doReq = () => {
    const headers = new Headers(options.headers || {});
    headers.set('X-Requested-With', 'EduCore');
    if (memoryAccessToken) {
      headers.set('Authorization', `Bearer ${memoryAccessToken}`);
    }
    return fetch(path, { ...options, headers, credentials: 'include' });
  };

  const hadToken = Boolean(memoryAccessToken);
  let retried = false;
  let res = await doReq();
  if (res.status === 401) {
    const refreshed = await tryRefreshSession();
    if (refreshed?.accessToken) {
      retried = true;
      res = await doReq();
    }
  }

  if (!res.ok) {
    let msg = `Faylni yuklashda xatolik (${res.status})`;
    try {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const errData = await res.json();
        if (errData?.error) msg = errData.error;
      }
    } catch {
      // ignore
    }
    if (res.status === 401 && (retried || (hadToken && !memoryAccessToken))) {
      if (retried) memoryAccessToken = null;
      sessionExpiredHandler?.();
    }
    throw new ApiError(msg, res.status);
  }

  const disp = res.headers.get('content-disposition') || '';
  let filename = 'educore-document.pdf';
  const matchUtf = disp.match(/filename\*=UTF-8''([^;]+)/i);
  const matchPlain = disp.match(/filename="?([^";]+)"?/i);
  if (matchUtf?.[1]) {
    try {
      filename = decodeURIComponent(matchUtf[1]);
    } catch {
      filename = matchUtf[1];
    }
  } else if (matchPlain?.[1]) {
    filename = matchPlain[1];
  }

  const blob = await res.blob();
  return { blob, filename };
}

export async function tryRefreshSession(): Promise<RefreshResult | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    let authRejected = false;
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'EduCore' },
      });
      if (res.ok) {
        const data = (await res.json()) as RefreshResult;
        if (data?.accessToken) {
          memoryAccessToken = data.accessToken;
          return data;
        }
      } else if (res.status === 401 || res.status === 403) {
        authRejected = true;
      }
    } catch {
      // Transient network error: do NOT wipe access token
      return null;
    }

    if (tokenRecoveryHandler) {
      try {
        const recovered = await tokenRecoveryHandler();
        if (recovered?.accessToken) {
          memoryAccessToken = recovered.accessToken;
          return recovered;
        }
      } catch {
        // Recovery failed
      }
    }

    if (authRejected) {
      memoryAccessToken = null;
    }
    return null;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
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

  const hadToken = Boolean(memoryAccessToken);
  let retried = false;
  let res: Response;
  try {
    res = await doFetch();
    if (res.status === 401) {
      const refreshed = await tryRefreshSession();
      if (refreshed?.accessToken) {
        retried = true;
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
    if (res.status === 401 && (retried || (hadToken && !memoryAccessToken))) {
      if (retried) memoryAccessToken = null;
      sessionExpiredHandler?.();
      msg = 'Sessiya muddati tugadi. Iltimos, qaytadan tizimga kiring.';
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

let memoryToken: string | null = null;

export function setMemoryToken(token: string | null) {
  memoryToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'AskioFix');
  if (memoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError('Network error while contacting server. Please check your connection and try again.', 0);
  }

  const text = await response.text();
  let data: Record<string, unknown> = {};
  let parsedJson = false;

  if (text.trim()) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
        parsedJson = true;
      }
    } catch {
      parsedJson = false;
    }
  }

  if (!response.ok) {
    const msg =
      parsedJson && typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (HTTP ${response.status}). Please try again.`;
    throw new ApiError(msg, response.status);
  }

  if (!parsedJson) {
    throw new ApiError('Unexpected response format from server. Please try again.', response.status);
  }

  return data as T;
}

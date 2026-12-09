import { NativeModules } from 'react-native';
import { APIEnvelope, APIErrorEnvelope } from '../../models/api';

const nativeConfig = NativeModules.MiaoxunConfigModule as
  | { apiBaseURL?: unknown; buildNumber?: unknown }
  | undefined;

const nativeBinaryModule = NativeModules.MiaoxunDocumentPickerModule as
  | {
      requestBinary: (
        method: 'GET' | 'POST',
        path: string,
        token: string,
        uri: string,
        headers: Record<string, string>,
        maximumUploadBytes: number,
        maximumResponseBytes: number,
      ) => Promise<{ status: number; body: string; requestId?: string }>;
    }
  | undefined;

const defaultRequestTimeoutMs = 20000;
export const longRequestTimeoutMs = 45000;

export class MiaoxunApiError extends Error {
  status?: number;
  code?: string;
  retryable?: boolean;
  details?: Record<string, unknown>;
  requestId?: string;
  isNetworkError: boolean;
  isTimeout: boolean;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryable?: boolean;
      details?: Record<string, unknown>;
      requestId?: string;
      isNetworkError?: boolean;
      isTimeout?: boolean;
    } = {},
  ) {
    super(message);
    this.name = 'MiaoxunApiError';
    this.status = options.status;
    this.code = options.code;
    this.retryable = options.retryable;
    this.details = options.details;
    this.requestId = options.requestId;
    this.isNetworkError = options.isNetworkError || false;
    this.isTimeout = options.isTimeout || false;
  }
}

export const isAuthSessionError = (error: unknown) =>
  error instanceof MiaoxunApiError && error.status === 401;

const API_BASE_URL =
  typeof nativeConfig?.apiBaseURL === 'string' ? nativeConfig.apiBaseURL : '';
const appBuildNumber = String(nativeConfig?.buildNumber ?? '');
const appBuildHeaders: Record<string, string> = /^\d+$/.test(appBuildNumber)
  ? { 'X-Miaoxun-App-Build': appBuildNumber }
  : {};

const normalizedApiBaseURL = (() => {
  const value = API_BASE_URL.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Miaoxun API_BASE_URL must be an absolute HTTP(S) origin.');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    (url.pathname && url.pathname !== '/') ||
    url.search ||
    url.hash
  ) {
    throw new Error('Miaoxun API_BASE_URL must be an absolute HTTP(S) origin.');
  }
  return url.origin;
})();

const sanitizeUrlForLog = (url: string) =>
  url
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
      '[id]',
    )
    .replace(/(\/ai-id\/)\d{8,20}(?=\/|[?#]|$)/gi, '$1[id]')
    .replace(/([?&][^=&#]+)=([^&#]*)/g, '$1=[redacted]');

const summarizeDataForLog = (value: object) => {
  if (Array.isArray(value)) {
    return `[array:${value.length}]`;
  }
  const input = value as Record<string, unknown>;
  return {
    keys: Object.keys(input).slice(0, 16),
    registeredAgents:
      input.agents &&
      typeof input.agents === 'object' &&
      Array.isArray((input.agents as { registered?: unknown }).registered)
        ? (input.agents as { registered: unknown[] }).registered.length
        : undefined,
    ownedAgents:
      input.agents &&
      typeof input.agents === 'object' &&
      Array.isArray((input.agents as { owned?: unknown }).owned)
        ? (input.agents as { owned: unknown[] }).owned.length
        : undefined,
    stationContent:
      input.stationContent && typeof input.stationContent === 'object'
        ? Object.fromEntries(
            Object.entries(input.stationContent as Record<string, unknown>).map(
              ([key, item]) => [key, Array.isArray(item) ? item.length : null],
            ),
          )
        : undefined,
  };
};

const summarizeBodyForLog = (value: unknown): unknown => {
  if (!value || typeof value !== 'object') {
    return value === null || value === undefined ? value : `[${typeof value}]`;
  }
  if (Array.isArray(value)) {
    return `[array:${value.length}]`;
  }
  const input = value as Record<string, unknown>;
  return {
    keys: Object.keys(input).slice(0, 16),
    data:
      input.data && typeof input.data === 'object'
        ? summarizeDataForLog(input.data)
        : undefined,
  };
};

const logNetworkEvent = (
  phase: 'request' | 'response' | 'error',
  payload: Record<string, unknown>,
) => {
  console.info('[MiaoxunNetwork]', {
    environment: __DEV__ ? 'debug' : 'testflight',
    apiBaseURL: API_BASE_URL,
    ...payload,
    phase,
  });
};

export const buildApiUrl = (path: string) => {
  if (!/^\/api(?:[/?#]|$)/.test(path)) {
    throw new Error('Miaoxun API paths must start with /api.');
  }
  return `${normalizedApiBaseURL}${path}`;
};

export const buildRealtimeUrl = (path: string) =>
  buildApiUrl(path).replace(/^http/i, 'ws');

const nativeBinaryHeaders = (headers: Record<string, string> = {}) => {
  const forbidden = new Set(['authorization', 'host', 'content-length']);
  return Object.fromEntries(
    Object.entries(headers).filter(
      ([key]) => !forbidden.has(key.toLowerCase()),
    ),
  );
};

/**
 * Binary work that starts from a platform URI or needs bounded native reads
 * must stay outside RN fetch: iOS image-provider URIs do not expose a
 * ReadableStream in the shipped fetch implementation.
 */
export async function requestNativeBinary(
  path: string,
  options: {
    method: 'GET' | 'POST';
    token: string;
    uri?: string;
    headers?: Record<string, string>;
    maximumUploadBytes: number;
    maximumResponseBytes: number;
  },
): Promise<{ status: number; body: string; requestId: string }> {
  const finalUrl = buildApiUrl(path);
  if (!nativeBinaryModule?.requestBinary)
    throw new Error('当前设备暂不支持受限二进制传输。');
  const requestId = createRequestId();
  logNetworkEvent('request', {
    method: options.method,
    url: sanitizeUrlForLog(finalUrl),
    requestId,
    hasAuthorization: true,
    hasBinaryBody: options.method === 'POST',
  });
  try {
    const result = await nativeBinaryModule.requestBinary(
      options.method,
      path,
      options.token,
      options.uri || '',
      {
        ...nativeBinaryHeaders(options.headers),
        ...appBuildHeaders,
        'X-Request-ID': requestId,
      },
      options.maximumUploadBytes,
      options.maximumResponseBytes,
    );
    if (
      !result ||
      !Number.isInteger(result.status) ||
      typeof result.body !== 'string'
    )
      throw new Error('二进制请求结果格式无效。');
    if (
      new TextEncoder().encode(result.body).byteLength >
      options.maximumResponseBytes
    )
      throw new Error('二进制请求响应超出限制。');
    const responseRequestId = result.requestId || requestId;
    await notifyAuthSessionExpired({
      status: result.status,
      token: options.token,
      requestId: responseRequestId,
      method: options.method,
      finalUrl,
    });
    logNetworkEvent('response', {
      method: options.method,
      url: sanitizeUrlForLog(finalUrl),
      requestId: responseRequestId,
      status: result.status,
    });
    return { ...result, requestId: responseRequestId };
  } catch (error) {
    logNetworkEvent('error', {
      method: options.method,
      url: sanitizeUrlForLog(finalUrl),
      requestId,
      errorType: error instanceof Error ? error.name : 'NetworkError',
    });
    if (error instanceof Error) throw error;
    throw new Error('二进制请求失败，请重试。');
  }
}

export async function readResponseBytes(
  response: Response,
  maximumBytes: number,
): Promise<Uint8Array> {
  const lengthHeader = response.headers?.get?.('content-length');
  if (lengthHeader && /^\d+$/.test(lengthHeader)) {
    const declaredLength = Number(lengthHeader);
    if (Number.isSafeInteger(declaredLength) && declaredLength > maximumBytes) {
      if (typeof response.body?.cancel === 'function')
        await response.body.cancel().catch(() => undefined);
      throw new Error('响应大小超出限制。');
    }
  }
  const body = response.body as
    | (ReadableStream<Uint8Array> & {
        getReader?: () => ReadableStreamDefaultReader<Uint8Array>;
      })
    | null;
  if (!body || typeof body.getReader !== 'function')
    throw new Error('当前网络响应不支持受限流读取。');
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error('响应大小超出限制。');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function requestBinary(
  path: string,
  options: {
    method: 'GET' | 'POST';
    token: string;
    headers?: Record<string, string>;
    body?: ArrayBuffer;
  },
): Promise<{
  response: Response;
  requestId: string;
  readBytes: (maximumBytes: number) => Promise<Uint8Array>;
  release: () => void;
}> {
  const finalUrl = buildApiUrl(path);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), defaultRequestTimeoutMs);
  const requestId = createRequestId();
  let released = false;
  let receivedResponse = false;
  let responseBodyConsumed = false;
  let activeResponse: Response | undefined;
  const release = () => {
    if (released) return;
    released = true;
    clearTimeout(timeout);
    if (
      !responseBodyConsumed &&
      typeof activeResponse?.body?.cancel === 'function'
    )
      activeResponse.body.cancel().catch(() => undefined);
  };
  try {
    logNetworkEvent('request', {
      method: options.method,
      url: sanitizeUrlForLog(finalUrl),
      requestId,
      hasAuthorization: true,
      hasBinaryBody: options.body !== undefined,
    });
    const response = await fetch(finalUrl, {
      method: options.method,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/octet-stream' } : {}),
        ...options.headers,
        ...appBuildHeaders,
        'X-Request-ID': requestId,
        Authorization: `Bearer ${options.token}`,
      },
      body: options.body,
      signal: controller.signal,
      redirect: 'manual',
    });
    receivedResponse = true;
    activeResponse = response;
    const responseRequestId =
      response.headers?.get?.('x-request-id') || requestId;
    await notifyAuthSessionExpired({
      status: response.status,
      token: options.token,
      requestId: responseRequestId,
      method: options.method,
      finalUrl,
    });
    logNetworkEvent('response', {
      method: options.method,
      url: sanitizeUrlForLog(finalUrl),
      requestId: responseRequestId,
      status: response.status,
    });
    return {
      response,
      requestId,
      readBytes: async maximumBytes => {
        try {
          const bytes = await readResponseBytes(response, maximumBytes);
          responseBodyConsumed = true;
          return bytes;
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') {
            logNetworkEvent('error', {
              method: options.method,
              url: sanitizeUrlForLog(finalUrl),
              requestId: responseRequestId,
              errorType: error.name,
            });
            throw new MiaoxunApiError(
              '请求超时，请确认手机与后端网络连接后重试。',
              {
                requestId: responseRequestId,
                isNetworkError: true,
                isTimeout: true,
              },
            );
          }
          throw error;
        } finally {
          release();
        }
      },
      release,
    };
  } catch (error) {
    logNetworkEvent('error', {
      method: options.method,
      url: sanitizeUrlForLog(finalUrl),
      requestId,
      errorType: error instanceof Error ? error.name : 'NetworkError',
    });
    if (error instanceof Error && error.name === 'AbortError') {
      throw new MiaoxunApiError('请求超时，请确认手机与后端网络连接后重试。', {
        requestId,
        isNetworkError: true,
        isTimeout: true,
      });
    }
    throw new MiaoxunApiError(
      '网络连接失败，请确认手机与后端网络连接后重试。',
      {
        requestId,
        isNetworkError: true,
      },
    );
  } finally {
    if (!receivedResponse) release();
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  expireSessionOnUnauthorized?: boolean;
};

type AuthSessionExpiredEvent = {
  token: string;
  requestId: string;
};

type AuthSessionExpiredHandler = (
  event: AuthSessionExpiredEvent,
) => void | Promise<void>;

let authSessionExpiredHandler: AuthSessionExpiredHandler | null = null;

export const setAuthSessionExpiredHandler = (
  handler: AuthSessionExpiredHandler | null,
) => {
  authSessionExpiredHandler = handler;
  return () => {
    if (authSessionExpiredHandler === handler) {
      authSessionExpiredHandler = null;
    }
  };
};

const createRequestId = () =>
  `mx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

async function notifyAuthSessionExpired({
  status,
  token,
  requestId,
  method,
  finalUrl,
  enabled = true,
}: {
  status: number;
  token?: string;
  requestId: string;
  method: string;
  finalUrl: string;
  enabled?: boolean;
}) {
  if (status !== 401 || !token || !enabled || !authSessionExpiredHandler)
    return;
  try {
    await Promise.resolve(authSessionExpiredHandler({ token, requestId }));
  } catch (error) {
    logNetworkEvent('error', {
      method,
      url: sanitizeUrlForLog(finalUrl),
      requestId,
      errorType:
        error instanceof Error ? error.name : 'SessionExpiryHandlerError',
      operation: 'expire-session',
    });
  }
}

export function handleAuthenticatedResponse({
  status,
  token,
  requestId,
  method,
  path,
}: {
  status: number;
  token: string;
  requestId?: string;
  method: string;
  path: string;
}) {
  return notifyAuthSessionExpired({
    status,
    token,
    requestId: requestId || createRequestId(),
    method,
    finalUrl: buildApiUrl(path),
  });
}

export async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const cancel = () =>
    Object.assign(new Error('Request cancelled'), { name: 'AbortError' });
  if (options.signal?.aborted) throw cancel();
  const finalUrl = buildApiUrl(path);
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(
    abort,
    options.timeoutMs || defaultRequestTimeoutMs,
  );
  const method = options.method || 'GET';
  const clientRequestId = createRequestId();
  const hasBody = options.body !== undefined;
  let response: Response;
  let responseText = '';

  try {
    logNetworkEvent('request', {
      method,
      url: sanitizeUrlForLog(finalUrl),
      requestId: clientRequestId,
      hasAuthorization: Boolean(options.token),
      requestBody: hasBody ? summarizeBodyForLog(options.body) : undefined,
    });
    response = await fetch(finalUrl, {
      method,
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
        ...appBuildHeaders,
        'X-Request-ID': clientRequestId,
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: hasBody ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    if (response.status !== 204) {
      responseText = await response.text();
    }
  } catch (error) {
    if (options.signal?.aborted) throw cancel();
    logNetworkEvent('error', {
      method,
      url: sanitizeUrlForLog(finalUrl),
      requestId: clientRequestId,
      errorType: error instanceof Error ? error.name : 'NetworkError',
    });
    if (
      controller.signal.aborted ||
      (error instanceof Error && error.name === 'AbortError')
    ) {
      throw new MiaoxunApiError('请求超时，请确认手机与后端网络连接后重试。', {
        requestId: clientRequestId,
        isNetworkError: true,
        isTimeout: true,
      });
    }
    throw new MiaoxunApiError(
      '网络连接失败，请确认手机与后端网络连接后重试。',
      {
        requestId: clientRequestId,
        isNetworkError: true,
      },
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }

  if (options.signal?.aborted) throw cancel();

  const responseRequestId =
    response.headers?.get?.('x-request-id') || clientRequestId;

  await notifyAuthSessionExpired({
    status: response.status,
    token: options.token,
    requestId: responseRequestId,
    method,
    finalUrl,
    enabled: options.expireSessionOnUnauthorized !== false,
  });

  if (response.status === 204) {
    logNetworkEvent('response', {
      method,
      url: sanitizeUrlForLog(finalUrl),
      requestId: responseRequestId,
      status: response.status,
      responseBody: null,
    });
    if (!response.ok) {
      throw new MiaoxunApiError(`请求失败：${response.status}`, {
        status: response.status,
        requestId: responseRequestId,
      });
    }
    return undefined as T;
  }

  const parsed: unknown = responseText ? parseJson(responseText) : null;
  const payload =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as APIEnvelope<T> | APIErrorEnvelope)
      : null;

  logNetworkEvent('response', {
    method,
    url: sanitizeUrlForLog(finalUrl),
    requestId: responseRequestId,
    status: response.status,
    responseBody: payload
      ? summarizeBodyForLog(payload)
      : responseText
      ? '[non-json response]'
      : null,
  });

  if (!response.ok) {
    const message =
      payload && 'error' in payload
        ? payload.error?.message || `请求失败：${response.status}`
        : `请求失败：${response.status}`;
    const details =
      payload && 'error' in payload ? payload.error?.details : undefined;
    throw new MiaoxunApiError(message, {
      status: response.status,
      code:
        payload && 'error' in payload
          ? payload.error?.code ?? details?.code
          : undefined,
      retryable:
        payload && 'error' in payload ? payload.error?.retryable : undefined,
      details,
      requestId:
        (payload && 'error' in payload && payload.error?.requestId) ||
        responseRequestId,
    });
  }

  if (!payload || !('data' in payload)) {
    throw new MiaoxunApiError('后端响应格式无效。', {
      status: response.status,
      requestId: responseRequestId,
    });
  }

  return payload.data;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

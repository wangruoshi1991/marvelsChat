import {
  assertMediaRetrievalPublicError,
  assertMediaRetrievalSearchResponse,
  getMediaRetrievalPublicError,
} from "../../shared/media-retrieval-public-contract.js";

const configuredApiTarget = typeof __MIAOXUN_MEDIA_RETRIEVAL_API_TARGET__ === "string"
  ? __MIAOXUN_MEDIA_RETRIEVAL_API_TARGET__
  : "";

const apiOrigin = typeof window !== "undefined" && window.location.protocol === "file:" ? configuredApiTarget : "";

export class MediaRetrievalApiError extends Error {
  constructor(status, code = "", message = "", retryable = undefined) {
    const contract = getMediaRetrievalPublicError(code);
    super(message || contract.message || `Request failed: ${status}`);
    this.name = "MediaRetrievalApiError";
    this.status = status;
    this.code = code;
    this.retryable = retryable ?? contract.retryable;
  }
}

const asHeaders = (token, headers = {}) => ({
  Accept: "application/json",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
  ...headers,
});

const isMediaRetrievalPath = (routePath) =>
  routePath.startsWith("/api/station/media-retrieval/") || routePath.startsWith("/api/agent-runs/");

const searchPath = "/api/station/media-retrieval/search";

const safePublicErrorFromResponse = ({ status, payload }) => {
  try {
    return assertMediaRetrievalPublicError(payload?.error, { status });
  } catch {
    return null;
  }
};

const request = async ({ path, token, method = "GET", body, headers = {} }) => {
  const contractHeaders = isMediaRetrievalPath(path)
    ? { "X-Miaoxun-Retrieval-Contract": "2" }
    : {};
  let response;
  try {
    response = await fetch(`${apiOrigin}${path}`, {
      method,
      headers: asHeaders(token, {
        ...contractHeaders,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    if (path === searchPath) throw new MediaRetrievalApiError(0, "search_receipt_unavailable");
    throw new MediaRetrievalApiError(0, "network_unavailable", "Network unavailable");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (isMediaRetrievalPath(path)) {
      const publicError = safePublicErrorFromResponse({ status: response.status, payload });
      if (path === searchPath && response.status >= 500 && !publicError) {
        throw new MediaRetrievalApiError(response.status, "search_receipt_unavailable");
      }
      throw new MediaRetrievalApiError(
        response.status,
        publicError?.code || "retrieval_service_unavailable",
        publicError?.message,
        publicError?.retryable,
      );
    }
    throw new MediaRetrievalApiError(
      response.status,
      String(payload?.error?.code || ""),
      String(payload?.error?.message || ""),
      payload?.error?.retryable,
    );
  }
  return payload?.data;
};

export const mediaRetrievalApi = {
  login: ({ identifier, password }) => request({
    path: "/api/auth/login",
    method: "POST",
    body: { identifier, password },
  }),
  logout: async (token) => {
    const data = await request({ path: "/api/auth/logout", method: "POST", token });
    if (data?.ok !== true) throw new MediaRetrievalApiError(502);
  },
  status: (token) => request({ path: "/api/station/media-retrieval/status", token }),
  enable: (token, idempotencyKey) => request({
    path: "/api/station/media-retrieval/enable",
    token,
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: { consentVersion: "media-retrieval-consent-v1" },
  }),
  search: async (token, input, idempotencyKey) => {
    if (typeof idempotencyKey !== "string" || !/^[A-Za-z0-9._-]{8,160}$/.test(idempotencyKey)) {
      throw new MediaRetrievalApiError(400, "retrieval_request_invalid");
    }
    const data = await request({
      path: searchPath,
      token,
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: input,
    });
    try {
      return assertMediaRetrievalSearchResponse(data);
    } catch {
      throw new MediaRetrievalApiError(502, "search_receipt_unavailable");
    }
  },
  reindex: (token, input, idempotencyKey) => request({
    path: "/api/station/media-retrieval/reindex",
    token,
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: input,
  }),
  deleteIndex: (token, idempotencyKey) => request({
    path: "/api/station/media-retrieval/index",
    token,
    method: "DELETE",
    headers: { "Idempotency-Key": idempotencyKey },
  }),
  events: (token, runId, afterSequence = 0) => request({
    path: `/api/agent-runs/${encodeURIComponent(runId)}/events?afterSequence=${encodeURIComponent(afterSequence)}`,
    token,
  }),
  mediaPreview: async (token, mediaAssetId) => {
    let response;
    try {
      response = await fetch(`${apiOrigin}/api/station/media-assets/${encodeURIComponent(mediaAssetId)}/file`, {
        headers: asHeaders(token),
      });
    } catch {
      return null;
    }
    if (response.status === 401) throw new MediaRetrievalApiError(401);
    if (!response.ok) return null;
    return URL.createObjectURL(await response.blob());
  },
};

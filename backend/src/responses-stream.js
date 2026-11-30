import { isAlbumResponsesModel } from "./agent-model-config.js";

const MAX_STREAM_BYTES = 1024 * 1024;

const terminalKinds = new Map([
  ["response.failed", "failed"],
  ["response.incomplete", "incomplete"],
  ["response.cancelled", "cancelled"],
  ["error", "error"],
]);
const responseStatuses = new Set(["completed", "failed", "in_progress", "cancelled", "queued", "incomplete"]);
const providerErrorCodes = new Set([
  "server_error", "internal_error", "invalid_request_error", "invalid_value", "invalid_parameter",
  "invalid_prompt", "invalid_json_schema", "unsupported_parameter", "unsupported_value",
  "context_length_exceeded", "rate_limit_exceeded", "insufficient_quota", "model_not_found",
  "content_filter", "content_policy_violation", "vector_store_timeout", "invalid_image",
  "invalid_image_format", "invalid_base64_image",
]);
const incompleteReasons = new Set(["max_output_tokens", "content_filter"]);

const networkErrorCodes = new Set([
  "ENOTFOUND", "EAI_AGAIN", "EAI_FAIL", "ENODATA",
  "ECONNREFUSED", "ECONNRESET", "ECONNABORTED", "EPIPE", "ETIMEDOUT", "ENETUNREACH", "EHOSTUNREACH", "EADDRNOTAVAIL",
  "ERR_TLS_CERT_ALTNAME_INVALID", "ERR_TLS_HANDSHAKE_TIMEOUT", "ERR_SSL_WRONG_VERSION_NUMBER",
  "ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE", "ERR_SSL_TLSV1_ALERT_PROTOCOL_VERSION",
  "ERR_SSL_UNEXPECTED_EOF_WHILE_READING", "CERT_HAS_EXPIRED", "CERT_NOT_YET_VALID",
  "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "CERT_SIGNATURE_FAILURE",
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET",
  "UND_ERR_RES_CONTENT_LENGTH_MISMATCH",
]);

function transportFailure(error, phase, signal, httpStatus) {
  if (signal.aborted) return new ResponsesStreamError("responses_aborted");
  const cause = error?.cause;
  let transportCode = "other";
  if (phase === "stream-decode") {
    if (error?.code === "ERR_ENCODING_INVALID_ENCODED_DATA") transportCode = "ERR_ENCODING_INVALID_ENCODED_DATA";
  } else if (phase === "request" && error instanceof TypeError && error.message === "fetch failed"
      && cause instanceof Error && cause.code == null && cause.message === "unexpected redirect") {
    // Node fetch rejects redirect mode "error" without exposing an HTTP response.
    transportCode = "redirect_rejected";
  } else {
    const code = cause?.code ?? (phase === "stream-read" ? error?.code : undefined);
    if (networkErrorCodes.has(code)) transportCode = code;
  }
  return new ResponsesStreamError("responses_transport_failed", { httpStatus, transportPhase: phase, transportCode });
}

function allowlisted(value, values) {
  if (value == null) return null;
  return values.has(value) ? value : "other";
}

function terminalDiagnostic(event) {
  return {
    terminalKind: terminalKinds.get(event.type),
    responseStatus: allowlisted(event.response?.status, responseStatuses),
    providerErrorCode: allowlisted(event.response?.error?.code ?? event.code, providerErrorCodes),
    incompleteReason: allowlisted(event.response?.incomplete_details?.reason, incompleteReasons),
  };
}

function terminalReceipt(response, model) {
  if (!response || typeof response !== "object" || Array.isArray(response)) return undefined;
  const safeCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  return {
    model: response.model === model ? model : null,
    usage: {
      input_tokens: safeCount(response.usage?.input_tokens),
      output_tokens: safeCount(response.usage?.output_tokens),
      total_tokens: safeCount(response.usage?.total_tokens),
      image_tokens: safeCount(response.usage?.image_tokens ?? response.usage?.input_tokens_details?.image_tokens),
    },
  };
}

export class ResponsesStreamError extends Error {
  constructor(code, { response, model, httpStatus, terminal, transportPhase, transportCode } = {}) {
    super(code);
    this.code = code;
    // Existing adapters expect a response-shaped receipt. Never retain the
    // raw terminal payload in this exception, even as a hidden property.
    const receipt = terminalReceipt(response, model);
    if (receipt) Object.defineProperty(this, "response", { value: receipt });
    if (Number.isInteger(httpStatus)) this.httpStatus = httpStatus;
    if (terminal) Object.assign(this, terminalDiagnostic(terminal));
    if (transportPhase) Object.assign(this, { transportPhase, transportCode });
  }
}

export function responsesStreamEndpoint(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ResponsesStreamError("invalid_responses_configuration");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
    throw new ResponsesStreamError("invalid_responses_configuration");
  }
  const basePath = url.pathname.replace(/\/+$/u, "");
  url.pathname = basePath.endsWith("/responses") ? basePath
    : basePath.endsWith("/v1") ? basePath + "/responses" : basePath + "/v1/responses";
  return url.href;
}

async function parseEventStream(body, signal, httpStatus, model) {
  const reader = body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let eventName = "";
  let eventData = [];
  let bytes = 0;
  let refused = false;

  function lineReceived(line) {
    if (line) {
      if (line.startsWith("data:")) eventData.push(line.slice(5).replace(/^ /u, ""));
      if (line.startsWith("event:")) eventName = line.slice(6).replace(/^ /u, "");
      return null;
    }
    const name = eventName;
    const data = eventData.join("\n");
    eventName = "";
    eventData = [];
    if (!data) return null;
    if (data === "[DONE]") throw new ResponsesStreamError("responses_missing_completion");
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      throw new ResponsesStreamError("invalid_responses_stream");
    }
    if (typeof event?.type !== "string" || (name && name !== event.type)) {
      throw new ResponsesStreamError("invalid_responses_stream");
    }
    if (event.type.startsWith("response.refusal.")) refused = true;
    if (event.type === "response.completed") {
      return { response: event.response, refused };
    }
    if (terminalKinds.has(event.type)) {
      throw new ResponsesStreamError("responses_terminal_failure", { response: event.response, model, terminal: event });
    }
    return null;
  }

  try {
    for (;;) {
      const { done, value } = await reader.read();
      bytes += value?.byteLength ?? 0;
      if (bytes > MAX_STREAM_BYTES) throw new ResponsesStreamError("responses_stream_limit");
      try {
        buffer += decoder.decode(value, { stream: !done });
      } catch (error) {
        throw transportFailure(error, "stream-decode", signal, httpStatus);
      }
      let offset = 0;
      for (const match of buffer.matchAll(/\r\n|\n|\r/gu)) {
        const end = match.index + match[0].length;
        if (!done && end === buffer.length && match[0] === "\r") break;
        const result = lineReceived(buffer.slice(offset, match.index));
        if (result) return result;
        offset = end;
      }
      if (done) throw new ResponsesStreamError("responses_missing_completion");
      buffer = buffer.slice(offset);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}

export function createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl = globalThis.fetch }) {
  const endpoint = responsesStreamEndpoint(baseUrl);
  if (typeof apiKey !== "string" || !apiKey.trim() || /\s/u.test(apiKey)
      || !isAlbumResponsesModel(model) || typeof fetchImpl !== "function") {
    throw new ResponsesStreamError("invalid_responses_configuration");
  }
  return async function readResponsesStream(body, { signal, timeoutMs }) {
    const controller = new AbortController();
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    if (requestSignal.aborted) throw new ResponsesStreamError("responses_aborted");
    let timer;
    let onAbort;
    let httpStatus;
    const stopped = new Promise((_, reject) => {
      onAbort = () => reject(new ResponsesStreamError("responses_aborted"));
      signal?.addEventListener("abort", onAbort, { once: true });
      timer = setTimeout(() => {
        reject(new ResponsesStreamError("responses_deadline"));
        controller.abort();
      }, timeoutMs);
    });
    const execute = async () => {
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "text/event-stream" },
        body,
        redirect: "error",
        signal: requestSignal,
      });
      if (Number.isInteger(response.status) && response.status >= 100 && response.status <= 599) httpStatus = response.status;
      if (response.redirected || (response.url && response.url !== endpoint) || !response.ok ||
        !/^text\/event-stream(?:\s*;|$)/iu.test(response.headers.get("content-type") || "") ||
        typeof response.body?.getReader !== "function") {
        // Never consume or serialize a non-SSE provider error body.
        throw new ResponsesStreamError("invalid_responses_transport", { httpStatus: response.status });
      }
      return parseEventStream(response.body, requestSignal, httpStatus, model);
    };
    try {
      return await Promise.race([stopped, execute()]);
    } catch (error) {
      if (error instanceof ResponsesStreamError) throw error;
      const phase = httpStatus === undefined ? "request" : "stream-read";
      throw transportFailure(error, phase, requestSignal, httpStatus);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      controller.abort();
    }
  };
}

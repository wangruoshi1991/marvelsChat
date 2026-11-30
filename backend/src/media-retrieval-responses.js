import { createResponsesStreamTransport, ResponsesStreamError, responsesStreamEndpoint } from "./responses-stream.js";

const MAX_TEXT_BYTES = 16 * 1024;
const MAX_IMAGE_BYTES = 512 * 1024;
const TOKEN_FIELDS = ["input_tokens", "output_tokens", "image_tokens", "total_tokens"];

function usageFor(response) {
  return Object.fromEntries(TOKEN_FIELDS.map(key => {
    const tokens = response.usage?.[key] ?? (key === "image_tokens" ? response.usage?.input_tokens_details?.image_tokens : null);
    return [key, Number.isSafeInteger(tokens) && tokens >= 0 ? tokens : null];
  }));
}

class RetrievalResponseError extends Error {
  constructor(code, { response, model } = {}) {
    super(code);
    this.code = code;
    this.responseReceived = Boolean(response && typeof response === "object" && !Array.isArray(response));
    if (this.responseReceived) {
      this.usage = usageFor(response);
      this.servedModel = response.model === model ? model : null;
    }
  }
}

export function mediaRetrievalResponsesEndpoint(baseUrl) {
  try {
    return responsesStreamEndpoint(baseUrl);
  } catch (error) {
    throw new RetrievalResponseError(error.code);
  }
}

function validText(text) {
  return typeof text === "string" && text.trim() && Buffer.byteLength(text) <= MAX_TEXT_BYTES;
}

function normalizedInput(input) {
  if (validText(input)) return input;
  const message = Array.isArray(input) && input.length === 1 ? input[0] : null;
  const [text, image] = Array.isArray(message?.content) && message.content.length === 2 ? message.content : [];
  if (message?.role !== "user" || text?.type !== "input_text" || !validText(text.text) ||
    image?.type !== "input_image" || typeof image.image_url !== "string") {
    throw new RetrievalResponseError("invalid_responses_input");
  }
  const prefixLength = "data:image/webp;base64,".length;
  if (image.image_url.length > prefixLength + 4 * Math.ceil(MAX_IMAGE_BYTES / 3) ||
    !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/u.test(image.image_url)) {
    throw new RetrievalResponseError("invalid_responses_input");
  }
  const base64 = image.image_url.slice(image.image_url.indexOf(",") + 1);
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || bytes.toString("base64") !== base64) {
    throw new RetrievalResponseError("invalid_responses_input");
  }
  return [{ role: "user", content: [
    { type: "input_text", text: text.text },
    { type: "input_image", image_url: image.image_url },
  ] }];
}

function completedValue(response, refused, model) {
  const error = code => new RetrievalResponseError(code, { response, model });
  if (!response || typeof response !== "object" || response.status !== "completed" ||
    response.model !== model || !Array.isArray(response.output)) {
    throw error("invalid_completed_responses");
  }
  const items = response.output.filter(item => item?.type !== "reasoning");
  const message = items.length === 1 ? items[0] : null;
  const content = message?.type === "message" && message.role === "assistant" &&
    message.status === "completed" && Array.isArray(message.content) ? message.content : [];
  if (refused || content.some(item => item?.type === "refusal")) {
    throw error("responses_refused");
  }
  if (content.length !== 1 || content[0]?.type !== "output_text" || typeof content[0].text !== "string") {
    throw error("invalid_responses_output");
  }
  let value;
  try {
    value = JSON.parse(content[0].text);
  } catch {
    throw error("invalid_responses_output");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw error("invalid_responses_output");
  }
  return value;
}

export function createMediaRetrievalResponses({
  baseUrl, apiKey, model, fetchImpl = globalThis.fetch, timeoutMs = 60_000,
}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new RetrievalResponseError("invalid_responses_configuration");
  }
  let read;
  try {
    read = createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl });
  } catch (error) {
    throw new RetrievalResponseError(error.code);
  }
  return Object.freeze({
    async complete(input, { assertDispatchAllowed, signal } = {}) {
      const body = JSON.stringify({ model, stream: true, input: normalizedInput(input) });
      try {
        assertDispatchAllowed?.();
        signal?.throwIfAborted();
      } catch (error) {
        const undispatched = new RetrievalResponseError("responses_dispatch_blocked");
        undispatched.undispatched = true;
        undispatched.cause = error;
        throw undispatched;
      }
      try {
        const { response, refused } = await read(body, { signal, timeoutMs });
        return { value: completedValue(response, refused, model), usage: usageFor(response) };
      } catch (error) {
        if (error instanceof ResponsesStreamError) throw new RetrievalResponseError(error.code, { response: error.response, model });
        throw error;
      }
    },
  });
}

import { createResponsesStreamTransport, ResponsesStreamError } from "./responses-stream.js";

const MAX_REQUEST_BYTES = 256 * 1024;
const MAX_TEXT_BYTES = 64 * 1024;
const MAX_INPUT_ITEMS = 160;
const MAX_TOOLS = 32;
const namePattern = /^[A-Za-z0-9_-]{1,64}$/u;
const idPattern = /^[A-Za-z0-9_-]{1,160}$/u;

const isObject = value => Boolean(value && typeof value === "object" && !Array.isArray(value));
const validText = value => typeof value === "string" && value.trim() && Buffer.byteLength(value) <= MAX_TEXT_BYTES;

function responseReceipt(response, model) {
  if (!isObject(response)) return null;
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const prompt = count(response.usage?.input_tokens);
  const completion = count(response.usage?.output_tokens);
  return {
    servedModel: response.model === model ? model : null,
    usage: {
      prompt_tokens: prompt,
      completion_tokens: completion,
      total_tokens: response.usage?.total_tokens == null && prompt != null && completion != null
        ? count(prompt + completion) : count(response.usage?.total_tokens),
    },
  };
}

export class AgentResponsesError extends Error {
  constructor(code, { response, model, httpStatus, terminal, transport } = {}) {
    super(code);
    this.code = code;
    this.receipt = responseReceipt(response, model);
    if (Number.isInteger(httpStatus)) this.httpStatus = httpStatus;
    if (terminal) this.terminal = terminal;
    if (transport) this.transport = transport;
  }
}
const fail = code => { throw new AgentResponsesError(code); };

function functionCall(item) {
  if (typeof item.call_id !== "string" || !idPattern.test(item.call_id)
      || typeof item.name !== "string" || !namePattern.test(item.name)
      || (item.id !== undefined && (typeof item.id !== "string" || !idPattern.test(item.id)))
      || !validText(item.arguments)) return null;
  let parsed;
  try { parsed = JSON.parse(item.arguments); }
  catch { return null; }
  if (!isObject(parsed)) return null;
  return { type: "function_call", ...(item.id ? { id: item.id } : {}),
    call_id: item.call_id, name: item.name, arguments: item.arguments };
}

function reasoningItem(item) {
  const { id, encrypted_content: encryptedContent, summary } = item;
  if (typeof id !== "string" || !idPattern.test(id) || !Array.isArray(summary) || summary.length > 32
      || !validText(encryptedContent)
      || summary.some(part => part?.type !== "summary_text" || !validText(part.text))) return null;
  return {
    type: "reasoning",
    id,
    summary: summary.map(part => ({ type: "summary_text", text: part.text })),
    encrypted_content: encryptedContent,
  };
}

function normalizeInput(input) {
  if (!Array.isArray(input) || !input.length || input.length > MAX_INPUT_ITEMS) fail("invalid_agent_responses_input");
  const calls = new Set();
  const pending = new Set();
  const items = input.map(item => {
    if (!isObject(item)) fail("invalid_agent_responses_input");
    if ((item.role === "user" || item.role === "assistant") && item.type === undefined) {
      if (pending.size || !validText(item.content)) fail("invalid_agent_responses_input");
      return { role: item.role, content: item.content };
    }
    if (item.type === "reasoning") {
      const reasoning = reasoningItem(item);
      if (!reasoning || pending.size) fail("invalid_agent_responses_input");
      return reasoning;
    }
    if (item.type === "function_call") {
      const call = functionCall(item);
      if (!call || calls.has(call.call_id)) fail("invalid_agent_responses_input");
      calls.add(call.call_id);
      pending.add(call.call_id);
      return call;
    }
    if (item.type === "function_call_output") {
      if (!pending.delete(item.call_id) || !validText(item.output)) fail("invalid_agent_responses_input");
      return { type: "function_call_output", call_id: item.call_id, output: item.output };
    }
    return fail("invalid_agent_responses_input");
  });
  if (pending.size || !items.some(item => item.role === "user")) fail("invalid_agent_responses_input");
  return items;
}

function normalizeTools(tools) {
  if (tools === null) return [];
  if (!Array.isArray(tools) || !tools.length || tools.length > MAX_TOOLS) fail("invalid_agent_responses_tools");
  const names = new Set();
  return tools.map(tool => {
    if (!isObject(tool) || typeof tool.name !== "string" || !namePattern.test(tool.name) || names.has(tool.name)
        || !validText(tool.description) || !isObject(tool.parameters) || tool.parameters.type !== "object") {
      fail("invalid_agent_responses_tools");
    }
    names.add(tool.name);
    // Existing schemas include optional arguments; only emit their actual
    // contract, without asking the provider to impose strict-schema rewrites.
    return { type: "function", name: tool.name, description: tool.description, parameters: tool.parameters, strict: false };
  });
}

function completedTurn(response, refused, { model, requireJson, allowedTools, previousCalls }) {
  const invalid = code => { throw new AgentResponsesError(code, { response, model }); };
  if (!isObject(response) || response.status !== "completed" || response.model !== model
      || !Array.isArray(response.output)) invalid("invalid_completed_agent_responses");
  if (refused || response.output.some(item => item?.type === "message" &&
    Array.isArray(item.content) && item.content.some(part => part?.type === "refusal"))) {
    invalid("agent_responses_refused");
  }

  const names = new Set(allowedTools.map(tool => tool.name));
  const calls = new Set(previousCalls);
  const responseCalls = [];
  const assistantItems = [];
  let reply = "";
  for (const item of response.output) {
    if (item?.type === "reasoning") {
      // Only stateless continuation metadata can be replayed. An ID-only
      // item could reference server state that store:false does not retain.
      const reasoning = reasoningItem(item);
      if (reasoning) assistantItems.push(reasoning);
      continue;
    }
    if (item?.type === "function_call") {
      const call = functionCall(item);
      if (!call || (!["completed", undefined].includes(item.status)) || requireJson
          || !names.has(call.name) || calls.has(call.call_id) || responseCalls.length > 0) {
        invalid("invalid_agent_responses_tool_call");
      }
      calls.add(call.call_id);
      responseCalls.push({ id: call.call_id, name: call.name, arguments: call.arguments });
      assistantItems.push(call);
      continue;
    }
    if (item?.type !== "message" || item.role !== "assistant" || item.status !== "completed" || reply
        || !Array.isArray(item.content) || item.content.length !== 1
        || item.content[0]?.type !== "output_text" || !validText(item.content[0].text)) {
      invalid("invalid_agent_responses_output");
    }
    reply = item.content[0].text.trim();
    // A tool turn can include a plain-text preamble. Replay it in wire order
    // while rejecting any message following a pending tool invocation.
    if (responseCalls.length) invalid("invalid_agent_responses_output");
    assistantItems.push({ role: "assistant", content: item.content[0].text });
  }
  if (!reply && !responseCalls.length) invalid("invalid_agent_responses_output");
  return {
    reply,
    assistantItems: responseCalls.length ? assistantItems : [],
    toolCalls: responseCalls,
    ...responseReceipt(response, model),
  };
}

export function createAgentResponsesTransport({ baseUrl, apiKey, model, fetchImpl = globalThis.fetch }) {
  let read;
  try {
    read = createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl });
  } catch (error) {
    throw new AgentResponsesError(error.code);
  }
  return Object.freeze({
    async complete({ system, input, tools = null, requireJson = false, timeoutMs = 60_000, signal }) {
      if (!validText(system) || typeof requireJson !== "boolean" || (requireJson && tools !== null)
        || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 1_200_000) fail("invalid_agent_responses_input");
      const conversation = normalizeInput(input);
      const allowedTools = normalizeTools(tools);
      // The specialist service validates the dispatch prompt's JSON contract.
      // Omit the gateway JSON format option for the album Responses path.
      const body = JSON.stringify({
        model,
        stream: true,
        store: false,
        instructions: system,
        input: conversation,
        ...(allowedTools.length ? { tools: allowedTools, tool_choice: "auto", parallel_tool_calls: false,
          include: ["reasoning.encrypted_content"] } : {}),
      });
      if (Buffer.byteLength(body) > MAX_REQUEST_BYTES) fail("agent_responses_request_limit");
      try {
        const { response, refused } = await read(body, { timeoutMs, signal });
        return completedTurn(response, refused, {
          model, requireJson, allowedTools, previousCalls: conversation.filter(item => item.type === "function_call").map(item => item.call_id),
        });
      } catch (error) {
        if (error instanceof ResponsesStreamError) {
          const terminal = error.terminalKind ? {
            kind: error.terminalKind,
            status: error.responseStatus,
            providerCode: error.providerErrorCode,
            incompleteReason: error.incompleteReason,
          } : null;
          const transport = error.transportPhase ? { phase: error.transportPhase, code: error.transportCode } : null;
          throw new AgentResponsesError(error.code, { response: error.response, model, httpStatus: error.httpStatus, terminal, transport });
        }
        throw error;
      }
    },
  });
}

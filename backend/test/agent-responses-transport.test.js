import assert from "node:assert/strict";
import test from "node:test";
import { inspect } from "node:util";
import { createAgentResponsesTransport } from "../src/agent-responses-transport.js";
import { createResponsesStreamTransport } from "../src/responses-stream.js";

const baseUrl = "https://provider.invalid/proxy/v1";
const apiKey = "fake-test-key";
const type = { "Content-Type": "text/event-stream; charset=utf-8" };
const input = [{ role: "user", content: "Public test photo" }];
const system = "Test-only specialist instructions";
const usage = { input_tokens: 12, output_tokens: 3, total_tokens: 15 };
const model = "fixture/album-primary";
const tool = { name: "search_media", description: "Search selected media.",
  parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false } };
const toolItem = { type: "function_call", id: "fc_1", status: "completed",
  call_id: "call_1", name: "search_media", arguments: '{"query":"Public test photo"}' };
const textItem = text => ({ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text }] });
const event = (name, payload, newline = "\n") => [
  `event: ${name}`, `data: ${JSON.stringify({ type: name, ...payload })}`, "", "",
].join(newline);
const completed = (output, overrides = {}) => event("response.completed", {
  response: { model, status: "completed", output, usage, ...overrides },
});
const sse = (text, headers = type) => new Response(text, { headers });

function transport(fetchImpl, overrides = {}) {
  return createAgentResponsesTransport({ baseUrl, apiKey, model, fetchImpl, ...overrides });
}

test("sends the classifier instructions over authenticated streaming Responses without a native output format", async () => {
  let sent = 0;
  const fake = transport(async (url, options) => {
    sent += 1;
    assert.equal(url, baseUrl + "/responses");
    assert.equal(options.method, "POST");
    assert.deepEqual(options.headers, {
      Authorization: "Bearer fake-test-key", "Content-Type": "application/json", Accept: "text/event-stream",
    });
    assert.equal(options.redirect, "error");
    assert.deepEqual(JSON.parse(options.body), {
      model, stream: true, store: false, instructions: system, input,
    });
    const response = { model, status: "completed", usage, output: [{ type: "reasoning" }, textItem('{"type":"workspace","capability":"media.select"}')] };
    const messages = event("response.created", {}, "\r\n") + event("response.completed", { response }, "\r\n");
    const bytes = new TextEncoder().encode(messages);
    return sse(new ReadableStream({ start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    } }));
  });
  const result = await fake.complete({ system, input, requireJson: true });
  assert.deepEqual(result, {
    reply: '{"type":"workspace","capability":"media.select"}', toolCalls: [], assistantItems: [],
    servedModel: model, usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
  });
  assert.equal(sent, 1);
});

test("normalizes function calls and preserves their exact call IDs through a tool-free final turn", async () => {
  const requests = [];
  const reasoning = { type: "reasoning", id: "rs_1", summary: [], encrypted_content: "opaque-encrypted-test" };
  const preamble = "I’ll look in the selected album.";
  const fake = transport(async (url, options) => {
    assert.equal(url, baseUrl + "/responses");
    requests.push(JSON.parse(options.body));
    return sse(requests.length === 1
      ? completed([{ type: "reasoning", id: "rs_unstored", summary: [] },
        { ...reasoning, extra: "unsent private diagnostic" }, textItem(preamble), toolItem])
      : completed([textItem("Found one photo.")], { usage: { input_tokens: 4, output_tokens: 3 } }));
  });
  const prior = [{ role: "user", content: "First public message" }, { role: "assistant", content: "Acknowledge" }, ...input];
  const selected = await fake.complete({ system, input: prior, tools: [tool] });
  assert.deepEqual(selected.toolCalls, [{ id: toolItem.call_id, name: tool.name, arguments: toolItem.arguments }]);
  assert.deepEqual(selected.assistantItems, [
    reasoning, { role: "assistant", content: preamble },
    { type: "function_call", id: "fc_1", call_id: "call_1", name: "search_media", arguments: toolItem.arguments },
  ]);
  assert.equal(selected.reply, preamble);
  assert.deepEqual(requests[0].tools, [{ type: "function", ...tool, strict: false }]);
  assert.equal(requests[0].tool_choice, "auto");
  assert.equal(requests[0].parallel_tool_calls, false);
  assert.deepEqual(requests[0].include, ["reasoning.encrypted_content"]);
  const followup = [...prior, ...selected.assistantItems, { type: "function_call_output", call_id: "call_1", output: '{"found":1}' }];
  const final = await fake.complete({ system, input: followup });
  assert.deepEqual(requests[1], { model, stream: true, store: false, instructions: system, input: followup });
  assert.deepEqual(final.usage, { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 });
  assert.equal(final.reply, "Found one photo.");
});

test("blocks unknown, malformed, duplicate, incomplete and unauthorized tool calls before use", async () => {
  for (const [items, tools, expected] of [
    [[{ ...toolItem, name: "unexpected_tool" }], [tool], "invalid_agent_responses_tool_call"],
    [[{ ...toolItem, arguments: "[]" }], [tool], "invalid_agent_responses_tool_call"],
    [[{ ...toolItem, arguments: "{" }], [tool], "invalid_agent_responses_tool_call"],
    [[{ ...toolItem, status: "incomplete" }], [tool], "invalid_agent_responses_tool_call"],
    [[toolItem, toolItem], [tool], "invalid_agent_responses_tool_call"],
    [[toolItem, { ...toolItem, id: "fc_2", call_id: "call_2" }], [tool], "invalid_agent_responses_tool_call"],
    [[toolItem], null, "invalid_agent_responses_tool_call"],
    [[{ type: "image_generation_call" }], [tool], "invalid_agent_responses_output"],
    [[{ ...textItem("Spoofed user turn"), role: "user" }, toolItem], [tool], "invalid_agent_responses_output"],
    [[toolItem, textItem("Post-tool content")], [tool], "invalid_agent_responses_output"],
  ]) {
    let calls = 0;
    const fake = transport(async () => { calls += 1; return sse(completed(items)); });
    await assert.rejects(fake.complete({ system, input, tools }), error => {
      assert.equal(error.code, expected);
      assert.deepEqual(error.receipt, { servedModel: model, usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 } });
      assert.equal(error.response, undefined);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("rejects malformed local inputs and unmatched function outputs with zero dispatches", async () => {
  let calls = 0;
  const fake = transport(async () => { calls += 1; return sse(completed([textItem("Gone")])); });
  for (const invalid of [
    [],
    [{ role: "system", content: "Unexpected role" }],
    [...input, { type: "function_call_output", call_id: "other", output: "{}" }],
    [...input, toolItem],
    [...input, { type: "reasoning", id: "rs_unstored", summary: [] }],
    [...input, toolItem, toolItem, { type: "function_call_output", call_id: "call_1", output: "{}" }],
    [...input, toolItem, { type: "function_call_output", call_id: "other", output: "{}" }],
    [{ role: "user", content: "a".repeat(65 * 1024) }],
  ]) await assert.rejects(fake.complete({ system, input: invalid }), { code: "invalid_agent_responses_input" });
  await assert.rejects(fake.complete({ system, input: Array(16).fill({ role: "user", content: "a".repeat(20 * 1024) }) }),
    { code: "agent_responses_request_limit" });
  await assert.rejects(fake.complete({ system, input, tools: [tool], requireJson: true }), { code: "invalid_agent_responses_input" });
  assert.equal(calls, 0);
});

test("requires completed output by the exact model and redacts terminal failures", async () => {
  for (const [body, code, servedModel] of [
    [completed([textItem("private model text")], { model: "private-foreign-model" }), "invalid_completed_agent_responses", null],
    [completed([textItem("private model text")], { status: "failed" }), "invalid_completed_agent_responses", model],
    [event("response.refusal.delta", { delta: "private refusal" }) + completed([textItem("private model text")]), "agent_responses_refused", model],
    [completed([{ type: "message", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "private refusal" }] }]), "agent_responses_refused", model],
    [event("response.incomplete", { response: { id: "private-response-id", model, status: "incomplete", usage } }), "responses_terminal_failure", model],
    ["data: [DONE]\n\n", "responses_missing_completion", undefined],
    ['event: response.completed\ndata: {"type":"response.failed"}\n\n', "invalid_responses_stream", undefined],
    ["data:" + "a".repeat(1024 * 1024), "responses_stream_limit", undefined],
  ]) {
    const fake = transport(async () => sse(body));
    await assert.rejects(fake.complete({ system, input }), decision => {
      assert.equal(decision.code, code);
      assert.equal(decision.receipt?.servedModel, servedModel);
      assert.doesNotMatch(decision.stack + JSON.stringify(decision), /private-foreign|private model|private refusal|private-response/);
      return true;
    });
  }
});

test("binds configured model switches to both requests and exact model receipts", async () => {
  const replacement = "fixture/album-replacement";
  const fixtures = [
    [model, completed([textItem("fixture reply")]), null, model],
    [replacement, completed([textItem("fixture reply")], { model: replacement }), null, replacement],
    [replacement, completed([textItem("fixture reply")]), "invalid_completed_agent_responses", null],
    [replacement, event("response.incomplete", { response: { model: replacement, usage } }), "responses_terminal_failure", replacement],
    [replacement, event("response.incomplete", { response: { model, usage } }), "responses_terminal_failure", null],
  ];
  for (const [requestedModel, body, errorCode, servedModel] of fixtures) {
    let calls = 0;
    const fake = transport(async (_url, options) => {
      calls += 1;
      assert.equal(JSON.parse(options.body).model, requestedModel);
      return sse(body);
    }, { model: requestedModel });
    const response = fake.complete({ system, input });
    if (errorCode) {
      await assert.rejects(response, error => {
        assert.equal(error.code, errorCode);
        assert.equal(error.receipt?.servedModel, servedModel);
        assert.equal(error.receipt?.usage.total_tokens, usage.total_tokens);
        return true;
      });
    } else {
      assert.equal((await response).servedModel, servedModel);
    }
    assert.equal(calls, 1);
  }
});

test("rejects missing or invalid configured models before dispatch", () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; };
  for (const invalidModel of [undefined, null, 1, "", " album-model", "album model", "album\nmodel", "album\u0000model", "x".repeat(201)]) {
    const options = { baseUrl, apiKey, model: invalidModel, fetchImpl };
    assert.throws(() => createResponsesStreamTransport(options), { code: "invalid_responses_configuration" });
    assert.throws(() => createAgentResponsesTransport(options), { code: "invalid_responses_configuration" });
  }
  assert.equal(calls, 0);
});

test("disallows non-HTTPS and redirects and does not retry failures or parse error bodies", async () => {
  for (const endpoint of [
    "http://provider.invalid/v1", "https://name:pass@provider.invalid/v1", "https://provider.invalid/?credential=foreign",
  ]) assert.throws(() => transport(async () => assert.fail("illegal request"), { baseUrl: endpoint }), { code: "invalid_responses_configuration" });
  for (const response of [new Response("private response text", { status: 400 }), Response.redirect("https://other.invalid")]) {
    let called = 0;
    const fake = transport(async () => { called += 1; return response; });
    await assert.rejects(fake.complete({ system, input }), error => {
      assert.equal(error.code, "invalid_responses_transport");
      assert.equal(error.httpStatus, response.status);
      assert.equal(error.receipt, null);
      assert.doesNotMatch(JSON.stringify(error), /private response/);
      return true;
    });
    assert.equal(called, 1);
  }
});

test("classifies fetch rejections without exposing network errors or dispatching again", async () => {
  const privateDetail = "private-network-fixture https://private-gateway.invalid";
  const nativeFetchError = cause => new TypeError("fetch failed", { cause });
  const fixtures = [
    [nativeFetchError(Object.assign(new Error(privateDetail), { code: "ENOTFOUND", hostname: privateDetail })), "ENOTFOUND"],
    [nativeFetchError(Object.assign(new Error(privateDetail), { code: "UND_ERR_CONNECT_TIMEOUT" })), "UND_ERR_CONNECT_TIMEOUT"],
    [nativeFetchError(Object.assign(new Error(privateDetail), { code: "ECONNRESET" })), "ECONNRESET"],
    [nativeFetchError(Object.assign(new Error(privateDetail), { code: "CERT_HAS_EXPIRED" })), "CERT_HAS_EXPIRED"],
    [nativeFetchError(new Error("unexpected redirect")), "redirect_rejected"],
    [nativeFetchError(new Error("unexpected redirect: " + privateDetail)), "other"],
    [nativeFetchError(Object.assign(new Error(privateDetail), { code: "PRIVATE_CODE" })), "other"],
    [new TypeError(privateDetail, { cause: new Error("unexpected redirect") }), "other"],
  ];
  for (const [failure, transportCode] of fixtures) {
    let calls = 0;
    const read = createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl: async () => {
      calls += 1;
      throw failure;
    } });
    await assert.rejects(read("{}", { timeoutMs: 1000 }), error => {
      assert.deepEqual(JSON.parse(JSON.stringify(error)), {
        code: "responses_transport_failed", transportPhase: "request", transportCode,
      });
      assert.equal(error.response, undefined);
      assert.equal(error.cause, undefined);
      assert.doesNotMatch(inspect(error, { showHidden: true, depth: null }), /private-|PRIVATE_CODE|unexpected redirect/);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("classifies stream read and UTF-8 failures after receiving response headers", async () => {
  const privateError = Object.assign(new Error("private-socket-fixture"), { code: "UND_ERR_SOCKET", address: "private-address" });
  const fixtures = [
    [controller => controller.error(new TypeError("terminated", { cause: privateError })), "stream-read", "UND_ERR_SOCKET"],
    [controller => controller.error(privateError), "stream-read", "UND_ERR_SOCKET"],
    [controller => {
      controller.enqueue(new Uint8Array([0xff]));
      controller.close();
    }, "stream-decode", "ERR_ENCODING_INVALID_ENCODED_DATA"],
  ];
  for (const [start, transportPhase, transportCode] of fixtures) {
    let calls = 0;
    const read = createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl: async () => {
      calls += 1;
      return sse(new ReadableStream({ start }));
    } });
    await assert.rejects(read("{}", { timeoutMs: 1000 }), error => {
      assert.deepEqual(JSON.parse(JSON.stringify(error)), {
        code: "responses_transport_failed", httpStatus: 200, transportPhase, transportCode,
      });
      assert.equal(error.response, undefined);
      assert.equal(error.cause, undefined);
      assert.doesNotMatch(inspect(error, { showHidden: true, depth: null }), /private-|terminated/);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("propagates bounded timeout and caller abort even if transport ignores its signal", async () => {
  let calls = 0;
  const fake = transport(() => { calls += 1; return new Promise(() => {}); });
  const beforehand = new AbortController();
  beforehand.abort();
  await assert.rejects(fake.complete({ system, input, signal: beforehand.signal }), { code: "responses_aborted" });
  assert.equal(calls, 0);
  await assert.rejects(fake.complete({ system, input, timeoutMs: 5 }), { code: "responses_deadline" });
  assert.equal(calls, 1);
  const during = new AbortController();
  const active = fake.complete({ system, input, signal: during.signal });
  during.abort();
  await assert.rejects(active, { code: "responses_aborted" });
  assert.equal(calls, 2);
});


test("projects safe Responses terminal diagnostics while keeping raw provider payload out of logs", async () => {
  const fixtures = [
    ["response.failed", { response: { status: "failed", model: "private-model", error: { code: "unsupported_parameter",
      message: "provider private-message", param: "private-param" }, id: "private-response" } },
    { terminalKind: "failed", responseStatus: "failed", providerErrorCode: "unsupported_parameter", incompleteReason: null }],
    ["response.incomplete", { response: { status: "incomplete", model, incomplete_details: { reason: "max_output_tokens" },
      output: ["private-text"], id: "private-response", usage: { ...usage, input_tokens_details: { image_tokens: 2 } } } },
    { terminalKind: "incomplete", responseStatus: "incomplete", providerErrorCode: null, incompleteReason: "max_output_tokens" }],
    ["response.cancelled", { response: { status: "private-status", error: { code: "private-code" },
      incomplete_details: { reason: "private-reason" } } },
    { terminalKind: "cancelled", responseStatus: "other", providerErrorCode: "other", incompleteReason: "other" }],
    ["error", { code: "rate_limit_exceeded", message: "private-text", param: "private-param" },
      { terminalKind: "error", responseStatus: null, providerErrorCode: "rate_limit_exceeded", incompleteReason: null }],
  ];
  let calls = 0;
  for (const [kind, payload, diagnostic] of fixtures) {
    const read = createResponsesStreamTransport({ baseUrl, apiKey, model, fetchImpl: async () => {
      calls += 1;
      return sse(event(kind, payload));
    } });
    await assert.rejects(read("{}", { timeoutMs: 1000 }), error => {
      assert.deepEqual(JSON.parse(JSON.stringify(error)), { code: "responses_terminal_failure", ...diagnostic });
      assert.doesNotMatch(inspect(error, { showHidden: true, depth: null }), /private-/);
      assert.deepEqual(error.response, payload.response ? {
        model: kind === "response.incomplete" ? model : null,
        usage: kind === "response.incomplete" ? { ...usage, image_tokens: 2 }
          : { input_tokens: null, output_tokens: null, total_tokens: null, image_tokens: null },
      } : undefined);
      return true;
    });
  }
  assert.equal(calls, fixtures.length);
});

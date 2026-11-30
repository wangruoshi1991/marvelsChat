import assert from "node:assert/strict";
import test from "node:test";
import { createEvaluationResponses, EVALUATION_RESPONSES_MODEL } from "./shared-responses.mjs";

const key = "fixture-key";
const base = new URL("https://example.test/custom/v1");
const usage = { input_tokens: 6, output_tokens: 3, image_tokens: null, total_tokens: 9 };

const event = value => `event: ${value.type}\r\ndata: ${JSON.stringify(value)}\r\n\r\n`;
const completed = (value = { subject: "绿猫" }, extra = {}) => ({
  type: "response.completed",
  response: {
    model: EVALUATION_RESPONSES_MODEL,
    status: "completed",
    output: [
      { type: "reasoning" },
      { type: "message", role: "assistant", status: "completed", content: [
        { type: "output_text", text: JSON.stringify(value) },
      ] },
    ],
    usage,
    ...extra,
  },
});
const asStream = body => new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
const clientWith = (fetchImpl, extra = {}) => createEvaluationResponses({ baseUrl: base, apiKey: key, fetchImpl, ...extra });

test("sends only the approved text or image envelope and parses a fragmented completed event", async () => {
  const seen = [];
  const client = clientWith(async (url, options) => {
    assert.equal(url, new URL("responses", base.href + "/").href);
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer " + key);
    seen.push(JSON.parse(options.body));
    const bytes = Buffer.from(event({ type: "response.output_text.delta", delta: "ignored" }) + event(completed()));
    let position = 0;
    return asStream(new ReadableStream({
      pull(controller) {
        if (position === bytes.length) controller.close();
        else controller.enqueue(bytes.subarray(position, ++position));
      },
    }));
  });
  const text = '请返回 {"subject":"绿猫"}';
  const image = [{ role: "user", content: [
    { type: "input_text", text },
    { type: "input_image", image_url: "data:image/jpeg;base64,AA==" },
  ] }];
  for (const input of [text, image]) {
    assert.deepEqual(await client.complete(input), { value: { subject: "绿猫" }, usage });
  }
  assert.deepEqual(seen, [text, image].map(input => ({ model: EVALUATION_RESPONSES_MODEL, stream: true, input })));
});

test("accepts explicit HTTPS endpoint, rejects unsafe origins and remote image inputs", async () => {
  const endpoint = new URL("responses", base.href + "/").href;
  let calls = 0;
  const client = clientWith(async (url) => {
    assert.equal(url, endpoint);
    calls++;
    return asStream(event(completed()));
  }, { baseUrl: endpoint });
  await client.complete("text");
  for (const invalid of [
    new URL("http://example.test"), new URL("https://x:y@example.test"), new URL("https://example.test/#fragment"),
  ]) {
    assert.throws(() => clientWith(() => {}, { baseUrl: invalid }), { code: "invalid_responses_configuration" });
  }
  const input = [{ role: "user", content: [
    { type: "input_text", text: "fixture" },
    { type: "input_image", image_url: new URL("/public.jpg", base).href },
  ] }];
  await assert.rejects(client.complete(input), { code: "invalid_responses_input" });
  assert.equal(calls, 1);
});

test("rejects false 200 responses, redirects and missing terminal completion", async () => {
  await assert.rejects(clientWith(async () => new Response("{}", {
    headers: { "Content-Type": "application/json" },
  })).complete("test"), { code: "invalid_responses_transport", responseReceived: false });
  await assert.rejects(clientWith(async () => Response.redirect(
    new URL("/other-target", base).href, 302,
  )).complete("test"), { code: "invalid_responses_transport", responseReceived: false });
  await assert.rejects(clientWith(async () => asStream(
    event({ type: "response.output_text.delta", delta: "{}" }) + "data: [DONE]\n\n",
  )).complete("test"), { code: "responses_missing_completion", responseReceived: false });
  await assert.rejects(clientWith(async () => asStream(
    'event: response.completed\ndata: {"type":"response.created"}\n\n',
  )).complete("test"), { code: "invalid_responses_stream", responseReceived: false });
});

test("keeps billed terminal usage for model mismatch, refusal, invalid JSON and incomplete output", async () => {
  const response = completed().response;
  for (const [body, code] of [
    [event(completed({}, { model: "wrong-model" })), "invalid_completed_responses"],
    [event(completed("not an object")), "invalid_responses_output"],
    [event({ type: "response.refusal.delta", delta: "fixture" }) + event(completed()), "responses_refused"],
    [event({ type: "response.incomplete", response: { ...response, status: "incomplete" } }), "responses_terminal_failure"],
  ]) {
    await assert.rejects(clientWith(async () => asStream(body)).complete("test"), {
      code, responseReceived: true, usage,
    });
  }
});

test("caps streamed bytes and aborts a response body that never completes", async () => {
  await assert.rejects(clientWith(async () => asStream("x".repeat(1024 * 1024 + 1))).complete("test"), {
    code: "responses_stream_limit", responseReceived: false,
  });
  let cancelled = false;
  let signal;
  const client = clientWith(async (_url, options) => {
    signal = options.signal;
    return asStream(new ReadableStream({ cancel() { cancelled = true; } }));
  }, { timeoutMs: 20 });
  await assert.rejects(client.complete("test"), { code: "responses_deadline", responseReceived: false });
  assert.ok(signal.aborted);
  assert.ok(cancelled);
});

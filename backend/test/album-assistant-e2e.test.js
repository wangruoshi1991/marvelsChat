import assert from "node:assert/strict";
import test from "node:test";
import { albumAssistantE2EHeaders, sendAlbumMessageAndWait } from "../scripts/album-assistant-e2e.js";
import { requireAIClientContract, requireAgentWorkspaceContract } from "../src/ai-client-contract.js";

const inputId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const replyId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const mediaId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const otherId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const args = { token: "isolated-fixture", threadId: "thread", content: "找照片", clientMessageId: "stable-message-key" };
const messagesRoute = "/api/threads/thread/messages";
const resultsRoute = `${messagesRoute}/${replyId}/media-results`;
const copy = value => structuredClone(value);
const input = {
  id: inputId, threadId: args.threadId, senderType: "user",
  content: args.content, clientMessageId: args.clientMessageId,
};
const reply = (outcome, overrides = {}) => ({
  id: replyId, threadId: args.threadId, senderType: "agent",
  content: outcome === "found" ? "找到了匹配的素材。" : outcome === "empty"
    ? "这次没有找到匹配的素材。" : outcome === "pending"
      ? "正在查找匹配的素材。" : "这次检索结果无法确认。",
  metadata: { agentDispatch: { version: 1, kind: "workspace" }, albumAssistant: { outcome } },
  ...overrides,
});
const sent = (outcome = "pending") => ({ messages: [input, reply(outcome)] });
const validImage = {
  mediaAssetId: mediaId, kind: "image", matchedFrameTimestampMs: null,
  summary: "", matchReasons: [], scoreBucket: "high",
};

function fixture(...responses) {
  const calls = [];
  const api = async (route, options) => {
    calls.push({ route, ...options });
    assert.ok(responses.length, "The QA client made an unexpected request");
    const value = responses.shift();
    if (value instanceof Error) throw value;
    return copy(value);
  };
  return { calls, api };
}

test("real-provider checks declare the current AI and workspace contracts without starting the CLI on import", () => {
  let accepted = 0;
  const req = { get: key => albumAssistantE2EHeaders[key] };
  requireAIClientContract(req, null, () => { accepted++; });
  requireAgentWorkspaceContract(req, null, () => { accepted++; });
  assert.equal(accepted, 2);
  assert.equal(albumAssistantE2EHeaders["X-Miaoxun-Retrieval-Contract"], "2");
});

test("polls the original conversation reply, reads its media and replays exactly the accepted request", async () => {
  const history = [input, reply("pending"), reply("found", { id: otherId })];
  const { calls, api } = fixture(sent(), history, sent("found").messages, [validImage], sent("found"));
  const result = await sendAlbumMessageAndWait({ ...args, api, pause: async () => {} });
  assert.deepEqual(result, {
    ...sent("found"), reply: reply("found"), outcome: "found", results: [validImage], resultsRoute,
  });
  assert.deepEqual(calls.map(call => [call.route, call.method || "GET", call.expected || 200]), [
    [messagesRoute, "POST", 201],
    [messagesRoute, "GET", 200],
    [messagesRoute, "GET", 200],
    [resultsRoute, "GET", 200],
    [messagesRoute, "POST", 200],
  ]);
  assert.deepEqual(calls[0].body, calls[4].body);
  assert.equal(calls[0].body.clientMessageId, args.clientMessageId);
  assert.ok(calls.every(call => call.token === args.token));
});

test("a directly returned terminal reply does not need a separate history poll", async () => {
  const video = { ...validImage, kind: "video", matchedFrameTimestampMs: 3500 };
  const { calls, api } = fixture(sent("found"), [video], sent("found"));
  const result = await sendAlbumMessageAndWait({ ...args, api });
  assert.deepEqual(result.results, [video]);
  assert.equal(calls.length, 3);
});

test("empty verifies the unchanged reply ID and its empty authenticated media response", async () => {
  const { calls, api } = fixture(sent(), sent("empty").messages, [], sent("empty"));
  const result = await sendAlbumMessageAndWait({ ...args, api, expectedOutcome: "empty" });
  assert.deepEqual(result.results, []);
  assert.equal(result.reply.id, replyId);
  assert.deepEqual(calls[0].body, calls[3].body);
});

for (const kind of ["legacy-task", "reply", "clarify", "workspace-link", "private-fields"]) {
  test(`a ${kind} response is not accepted as a chat search`, async () => {
    const response = kind === "legacy-task" ? { task: { id: "old-task" } } : sent();
    if (kind === "reply" || kind === "clarify") response.messages[1].metadata.agentDispatch.kind = kind;
    if (kind === "workspace-link") response.messages[1].metadata.agentWorkspace = { id: otherId };
    if (kind === "private-fields") response.messages[1].metadata.albumAssistant.workspaceId = otherId;
    const { calls, api } = fixture(response);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api }), assert.AssertionError);
    assert.equal(calls.length, 1);
  });
}

for (const [outcome, expectedOutcome] of [["error", "found"], ["error", "empty"], ["empty", "found"], ["found", "empty"]]) {
  test(`a terminal ${outcome} cannot satisfy an expected ${expectedOutcome}`, async () => {
    const { calls, api } = fixture(sent(), sent(outcome).messages);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api, expectedOutcome }),
      new RegExp(`Unexpected Album AI search outcome: ${outcome}`));
    assert.equal(calls.filter(call => call.method === "POST").length, 1);
  });
}

test("empty never accepts a media response that contains a candidate", async () => {
  const { calls, api } = fixture(sent("empty"), [validImage]);
  await assert.rejects(sendAlbumMessageAndWait({ ...args, api, expectedOutcome: "empty" }), /must not deliver media/);
  assert.equal(calls.length, 2);
});

test("an unavailable or mismatched history reply is rejected before replay", async () => {
  for (const overrides of [{ threadId: "different-thread" }, { senderType: "user" }, { recalledAt: "now" }]) {
    const { calls, api } = fixture(sent(), [input, reply("found", overrides)]);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api }), assert.AssertionError);
    assert.equal(calls.length, 2);
  }
});

test("a found result requires unique authentic media and valid public fields", async () => {
  for (const results of [[], [validImage, validImage], [{ ...validImage, mediaAssetId: "bad" }],
    [{ ...validImage, retrievalRunIds: [otherId] }], [{ ...validImage, kind: "video" }]]) {
    const { calls, api } = fixture(sent("found"), results);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api }), assert.AssertionError);
    assert.equal(calls.length, 2);
  }
});

test("a QA deadline stops history polling without another search submission", async () => {
  let elapsed = 0;
  const { calls, api } = fixture(sent(), [input], [reply("pending")]);
  await assert.rejects(sendAlbumMessageAndWait({ ...args, api, timeoutMs: 10, pollMs: 5,
    now: () => elapsed, pause: async ms => { elapsed += ms; },
  }), /QA deadline/);
  assert.equal(elapsed, 10);
  assert.equal(calls.filter(call => call.method === "POST").length, 1);
});

test("same-key replay must preserve the original input and the exact terminal reply", async () => {
  for (const mutate of [
    response => { response.messages[0].id = otherId; },
    response => { response.messages[1].id = otherId; },
    response => { response.messages[1] = reply("pending"); },
  ]) {
    const replay = copy(sent("found"));
    mutate(replay);
    const { calls, api } = fixture(sent(), sent("found").messages, [validImage], replay);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api }), assert.AssertionError);
    assert.equal(calls.length, 4);
  }
});

test("uncertain send, history and result transport each stop without automatic resubmission", async () => {
  const unavailable = new Error("Isolated transport failure");
  for (const responses of [[unavailable], [sent(), unavailable], [sent("found"), unavailable]]) {
    const { calls, api } = fixture(...responses);
    await assert.rejects(sendAlbumMessageAndWait({ ...args, api }), error => error === unavailable);
    assert.equal(calls.length, responses.length);
    assert.equal(calls.filter(call => call.method === "POST").length, 1);
  }
});

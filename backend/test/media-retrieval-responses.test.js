import assert from "node:assert/strict";
import test from "node:test";
import { createMediaRetrievalResponses } from "../src/media-retrieval-responses.js";

const baseUrl = "https://models.example.test/v1";
const apiKey = "fixture-key";
const model = "fixture-retrieval-model";

function eventStream(type, response) {
  return new Response(`data: ${JSON.stringify({ type, response })}\n\n`, {
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("media Responses requires an explicit model before dispatch", () => {
  for (const invalidModel of [undefined, "", "invalid model"]) {
    assert.throws(() => createMediaRetrievalResponses({
      baseUrl, apiKey, model: invalidModel, fetchImpl: () => assert.fail("unexpected dispatch"),
    }), { code: "invalid_responses_configuration" });
  }
});

test("a failed terminal records usage and only the model matching the configured model", async () => {
  for (const servedModel of [model, "gpt-6.2-sol", undefined]) {
    const responses = createMediaRetrievalResponses({
      baseUrl, apiKey, model,
      fetchImpl: async (_url, options) => {
        assert.deepEqual(JSON.parse(options.body), { model, stream: true, input: "visible query" });
        return eventStream("response.failed", {
          status: "failed", model: servedModel, error: { code: "server_error", message: "private fixture message" },
          usage: { input_tokens: 3, output_tokens: 1, total_tokens: 4, input_tokens_details: { image_tokens: 2 } },
        });
      },
    });
    await assert.rejects(responses.complete("visible query"), {
      code: "responses_terminal_failure", responseReceived: true,
      servedModel: servedModel === model ? model : null,
      usage: { input_tokens: 3, output_tokens: 1, image_tokens: 2, total_tokens: 4 },
    });
  }
});

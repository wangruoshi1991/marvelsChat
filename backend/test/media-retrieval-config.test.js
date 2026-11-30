import assert from "node:assert/strict";
import test from "node:test";

process.env.DEFAULT_ADMIN_PASSWORD ||= "test-only-password";

const { createMediaRetrievalConfig: createRuntimeConfig } = await import("../src/config.js");
test("the active runtime ignores retired provider settings and defaults to disabled", () => {
  const config = createRuntimeConfig({
    MEDIA_RETRIEVAL_DASHSCOPE_API_KEY: "fixture-key",
    MEDIA_RETRIEVAL_DASHSCOPE_API_BASE_URL: "not-a-url",
    MEDIA_RETRIEVAL_CAPTION_MODEL: "",
    MEDIA_RETRIEVAL_EMBEDDING_DIMENSION: "768",
    MEDIA_RETRIEVAL_CAPTION_TIMEOUT_MS: "-1",
  });
  assert.deepEqual(config, { enabled: false, providerCallsEnabled: false, maxVideoFrames: 6, workerPollMs: 5000 });
});

test("media retrieval configuration validates current worker limits", () => {
  assert.throws(() => createRuntimeConfig({
    MEDIA_RETRIEVAL_MAX_VIDEO_FRAMES: "7",
  }), /MEDIA_RETRIEVAL_MAX_VIDEO_FRAMES must be between 1 and 6/);
  assert.throws(() => createRuntimeConfig({
    MEDIA_RETRIEVAL_WORKER_POLL_MS: "9007199254740992",
  }), /MEDIA_RETRIEVAL_WORKER_POLL_MS must be between/);
});

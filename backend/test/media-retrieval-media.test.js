import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";

const {
  MediaRetrievalMediaError,
  loadOwnedMediaBytes,
  normalizeImageForReranking,
  selectRepresentativeFrameTimestamps,
} = await import("../src/media-retrieval-media.js");

test("owned uploaded images are normalized within visual verification limits", async () => {
  const source = await sharp({
    create: { width: 4000, height: 2000, channels: 3, background: "#eab308" },
  }).jpeg().toBuffer();
  const loaded = await loadOwnedMediaBytes({
    asset: {
      id: "asset-1",
      userId: "user-1",
      status: "uploaded",
      deletedAt: null,
      storageKey: "private/asset-1.jpg",
      mimeType: "image/jpeg",
      kind: "image",
    },
    fetchOssObject: async () => new Response(source),
  });
  const normalized = await normalizeImageForReranking({ bytes: loaded.bytes });
  const metadata = await sharp(normalized.bytes).metadata();

  assert.equal(loaded.bytes.equals(source), true);
  assert.equal(normalized.mimeType, "image/webp");
  assert.ok(metadata.width <= 1024);
  assert.ok(metadata.height <= 1024);
  assert.ok(normalized.bytes.length <= 512 * 1024);
});

test("media helper refuses an unowned, deleted, or unavailable asset without storage details", async () => {
  await assert.rejects(
    () => loadOwnedMediaBytes({
      asset: { status: "deleted", storageKey: "private/should-not-read.jpg" },
      fetchOssObject: async () => {
        throw new Error("must not be called");
      },
    }),
    (error) => error instanceof MediaRetrievalMediaError && error.code === "asset_not_indexable",
  );
});

test("original media reads cancel declared or streamed oversized bodies and reject legacy body-less transports", async () => {
  const asset = { userId: "owner", status: "uploaded", storageKey: "owned-original", kind: "image", mimeType: "image/jpeg" };
  let cancelled = 0;
  const responses = [
    new Response(new ReadableStream({ cancel() { cancelled += 1; } }), { headers: { "content-length": String(26 * 1024 * 1024) } }),
    new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(26 * 1024 * 1024)); },
      cancel() { cancelled += 1; },
    })),
    { arrayBuffer: async () => Buffer.from("legacy transport") },
  ];
  for (const response of responses) await assert.rejects(
    loadOwnedMediaBytes({ asset, fetchOssObject: async () => response }),
    error => error.code === "asset_not_indexable");
  assert.equal(cancelled, 2);
});

test("representative video frame selection is ordered and never exceeds six frames", () => {
  const timestamps = selectRepresentativeFrameTimestamps({ durationSeconds: 120, maxFrames: 20 });
  assert.equal(timestamps.length, 6);
  assert.deepEqual([...timestamps].sort((left, right) => left - right), timestamps);
  assert.ok(timestamps[0] >= 0);
  assert.ok(timestamps.at(-1) < 120);
});

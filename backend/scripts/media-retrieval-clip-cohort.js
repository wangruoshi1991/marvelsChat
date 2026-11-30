import { closeDatabase } from "../src/db.js";
import { createMediaRetrievalClipRuntime } from "../src/media-retrieval-clip-runtime.js";

const [operation, userId] = process.argv.slice(2);
const isAccountId = value => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(value);
const methods = Object.freeze({
  status: "getAccountState",
  start: "startBackfill",
  activate: "activateAccount",
  rollback: "rollbackAccount",
  "quiesce-legacy": "quiesceLegacyImages",
  "purge-legacy": "purgeLegacyImages",
});

try {
  const runtime = createMediaRetrievalClipRuntime();
  if (!Object.hasOwn(methods, operation) || !runtime
    || !(runtime.allConsented ? isAccountId(userId) : runtime.userIds.includes(userId))) {
    throw new Error("Invalid operation or account outside the configured cohort.");
  }
  if (["activate", "quiesce-legacy", "purge-legacy"].includes(operation)) {
    if (!runtime.provider) throw new Error("Image encoder configuration is unavailable.");
    await runtime.provider.checkReady();
  }
  const videoCoverage = runtime.videoRepository && operation === "activate"
    ? await runtime.videoRepository.getVideoAccountState({ userId })
    : null;
  if (videoCoverage && !videoCoverage.complete) {
    console.log(JSON.stringify({ state: videoCoverage.state, videos: videoCoverage }));
    process.exitCode = 1;
  } else {
    const result = await runtime.repository[methods[operation]]({
      userId, ...(operation === "rollback" ? { stopClipOnly: true } : {}),
      ...(operation === "activate" && runtime.videoRepository ? { requireVideos: true } : {}),
    });
    if (operation === "start" && runtime.videoRepository) {
      await runtime.videoRepository.resetVideoBackfill({ userId });
    }
    const output = operation === "status" ? {
      ...result,
      ...(runtime.videoRepository ? { videos: await runtime.videoRepository.getVideoAccountState({ userId }) } : {}),
      legacyImageRetirement: await runtime.repository.getLegacyImageRetirementState({ userId, includeDetails: true }),
    } : result;
    console.log(JSON.stringify(output));
    if (operation === "activate" && (result.state !== "active" || !result.complete)) process.exitCode = 1;
    if (operation === "purge-legacy" && result.state !== "purged") process.exitCode = 1;
  }
} catch {
  console.error("Image cohort operation could not complete. Check the operation, cohort configuration, encoder and database.");
  process.exitCode = 1;
} finally {
  await closeDatabase();
}

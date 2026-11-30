import { query, withTransaction } from "./db.js";
import { createMediaRetrievalClipRuntime, mediaRetrievalClipRepository } from "./media-retrieval-clip-runtime.js";
import { createMediaRetrievalRepository } from "./media-retrieval-repository.js";
import { buildMediaRetrievalRuntimeStatus } from "./media-retrieval-runtime-status.js";
import { createMediaRetrievalUserService } from "./media-retrieval-user-service.js";
import { createMediaRetrievalVisualResolver } from "./media-retrieval-visual-resolver.js";
import { loadOwnedMediaBytes, normalizeImageForReranking, extractVideoFramesAtTimestamps } from "./media-retrieval-media.js";
import { fetchOssObject } from "./oss-service.js";

export const mediaRetrievalRepository = createMediaRetrievalRepository({ query, withTransaction });
const clip = createMediaRetrievalClipRuntime();
export const mediaRetrievalUserService = createMediaRetrievalUserService({
  repository: mediaRetrievalRepository,
  clipVideoRepository: clip?.videoRepository,
  clipRepository: mediaRetrievalClipRepository,
  clipProvider: clip?.provider,
  clipUserIds: clip?.userIds,
  clipAllConsented: clip?.allConsented,
  resolveCandidateVisuals: createMediaRetrievalVisualResolver({
    repository: mediaRetrievalRepository,
    media: {
      loadOwnedMediaBytes: input => loadOwnedMediaBytes({ ...input, fetchOssObject }),
      normalizeImageForReranking,
      extractVideoFramesAtTimestamps,
    },
  }),
  getRuntimeStatus: buildMediaRetrievalRuntimeStatus,
});

import { config } from "./config.js";
import { query, withTransaction } from "./db.js";
import { CLIP_IMAGE_ENCODER, createMediaRetrievalClipProvider } from "./media-retrieval-clip-provider.js";
import { createMediaRetrievalClipRepository } from "./media-retrieval-clip-repository.js";
import { createMediaRetrievalClipVideoRepository } from "./media-retrieval-clip-video-repository.js";
import { createMediaRetrievalRepository } from "./media-retrieval-repository.js";

export const mediaRetrievalClipRepository = createMediaRetrievalClipRepository({
  query, withTransaction, modelRevision: CLIP_IMAGE_ENCODER.revision,
  legacyRepository: createMediaRetrievalRepository({ query, withTransaction }),
});

export const mediaRetrievalClipVideoRepository = createMediaRetrievalClipVideoRepository({
  query, withTransaction, modelRevision: CLIP_IMAGE_ENCODER.revision,
});

export function createMediaRetrievalClipRuntime() {
  const { baseUrl, userIds, allConsented } = config.mediaRetrievalClip;
  if (!baseUrl) return null;
  let provider = null;
  if (config.mediaRetrieval.enabled && config.mediaRetrieval.providerCallsEnabled) {
    try {
      provider = createMediaRetrievalClipProvider({
        baseUrl,
        modelBaseUrl: config.newApi.baseUrl,
        apiKey: config.newApi.apiKey,
        model: config.newApi.albumModel,
      });
    } catch {
      // Missing dependencies leave retrieval unavailable.
    }
  }
  return {
    repository: mediaRetrievalClipRepository, provider, userIds, allConsented,
    videoRepository: mediaRetrievalClipVideoRepository,
  };
}

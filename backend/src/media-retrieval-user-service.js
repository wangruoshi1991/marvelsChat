import crypto from "node:crypto";
import { searchOwnedAlbumMediaMetadata } from "./media-text-search.js";
import { HttpError } from "./http-error.js";
import { MEDIA_RETRIEVAL_CONSENT_VERSION, OWNED_MEDIA_METADATA_METHOD } from "./media-retrieval-constants.js";
import { rerankMediaRetrievalVisualCandidates } from "./media-retrieval-reranker.js";
import { getMediaRetrievalErrorContract } from "./media-retrieval-errors.js";
import {
  buildVisualEmbeddingInput,
  toProviderVisualEmbeddingInput,
} from "./media-retrieval-embedding-input.js";
import {
  MEDIA_RETRIEVAL_ERROR_CONTRACTS,
  projectMediaRetrievalSearchResponse,
  projectMediaRetrievalSearchResult,
} from "../../shared/media-retrieval-public-contract.js";

export class MediaRetrievalServiceError extends Error {
  constructor(code) {
    const contract = getMediaRetrievalErrorContract(code);
    super(contract.message);
    this.name = "MediaRetrievalServiceError";
    this.code = code;
    this.status = contract.status;
    this.retryable = contract.retryable;
  }
}

const bucketScore = (score) => {
  if (!Number.isFinite(score)) return "low";
  if (score >= 0.75) return "high";
  if (score >= 0.5) return "medium";
  return "low";
};

const toPublicResults = (results = []) =>
  results.map((result) => projectMediaRetrievalSearchResult({
    mediaAssetId: result.mediaAssetId,
    kind: result.kind,
    matchedFrameTimestampMs: result.matchedFrameTimestampMs,
    summary: result.summary,
    matchReasons: result.matchReasons,
    scoreBucket: bucketScore(result.score),
  }));

const enabledProfile = async (repository, userId) => {
  const profile = await repository.getMediaRetrievalProfile({ userId });
  if (!profile || profile.indexState !== "enabled" || profile.consentVersion !== MEDIA_RETRIEVAL_CONSENT_VERSION) {
    throw new MediaRetrievalServiceError("retrieval_consent_required");
  }
  return profile;
};

const profileEpoch = (profile) => {
  const value = Number(profile?.indexEpoch);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new MediaRetrievalServiceError("retrieval_policy_unverifiable");
  }
  return value;
};

const operationRequestHash = (input) =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");

const MAX_PROVIDER_FAILURE_CODE_LENGTH = 120;

// Provider errors are untrusted input. Only an exact member of the shared
// public contract can cross this service boundary into a run or event.
const canonicalProviderFailureCode = (value) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= MAX_PROVIDER_FAILURE_CODE_LENGTH &&
  Object.hasOwn(MEDIA_RETRIEVAL_ERROR_CONTRACTS, value)
    ? value
    : "retrieval_service_unavailable";

// Hook errors belong to the workspace runtime. They must not be converted
// into a retrieval result that allows another provider call or fallback branch.
class WorkspaceModelHookError extends Error {
  constructor(cause) { super("Workspace model boundary stopped execution", { cause }); }
}

const reserveAndCall = async ({ repository, run, operation, countUserAction, assertAuthorized, invoke,
  beforeModelCall = null, afterModelCall = null }) => {
  await assertAuthorized();
  const reservation = await repository.reserveProviderBudget({
    userId: run.userId, agentRunId: run.id, jobId: null, operation, countUserAction,
  });
  if (!reservation?.reserved) return { value: null, blocked: true, failureCode: canonicalProviderFailureCode(reservation?.reasonCode) };
  let receipt = null;
  try {
    await assertAuthorized();
    if (beforeModelCall) {
      try { receipt = await beforeModelCall(); }
      catch (error) { throw new WorkspaceModelHookError(error); }
    }
  } catch (error) {
    try {
      await repository.settleProviderBudget({ reservationId: reservation.reservationId, disposition: "released", amountFen: 0 });
    } catch (settlementError) {
      // No provider was dispatched. Keep a workspace authorization/limit
      // rejection if independent retrieval settlement also cannot be stored.
      if (!(error instanceof WorkspaceModelHookError)) throw settlementError;
    }
    throw error;
  }
  const startedAt = Date.now();
  let responseReceipt = null;
  let value = null;
  let failure = null;
  try { value = await invoke(reservation, captured => { responseReceipt = captured; }); }
  catch (error) { failure = error; }
  try {
    await repository.settleProviderBudget({
      reservationId: reservation.reservationId, disposition: failure && !responseReceipt ? "unknown" : "estimated", amountFen: reservation.amountFen,
    });
  } catch (error) {
    if (beforeModelCall || afterModelCall) throw new WorkspaceModelHookError(new HttpError(504,
      "检索预算回执未能保存，不能自动重试。", { code: "WORKSPACE_MODEL_RESULT_UNKNOWN" }));
    throw error;
  }
  if (afterModelCall) {
    if (!responseReceipt) throw new WorkspaceModelHookError(new HttpError(504,
      "检索模型响应无法确认，不能自动重试。", { code: "WORKSPACE_MODEL_RESULT_UNKNOWN" }));
    try {
      await afterModelCall({ receipt,
        provider: responseReceipt.provider, model: responseReceipt.model,
        servedModel: responseReceipt.servedModel ?? null,
        tokenUsage: responseReceipt.tokenUsage,
        latencyMs: responseReceipt.latencyMs ?? Date.now() - startedAt });
    } catch (error) { throw new WorkspaceModelHookError(error); }
  }
  if (failure) return { value: null, blocked: true, failureCode: canonicalProviderFailureCode(failure?.code) };
  return { value, blocked: false, failureCode: null };
};

const CLIP_IMAGE_METHOD = "chinese-clip-image-v1";
const CLIP_VIDEO_METHOD = "chinese-clip-video-v1";
const CLIP_MIXED_METHOD = "chinese-clip-mixed-v1";
const CLIP_CANDIDATE_LIMIT = 20;

const mergeMediaKinds = (images, videos) => {
  const results = [];
  for (let index = 0; index < Math.max(images.length, videos.length); index++) {
    if (images[index]) results.push(images[index]);
    if (videos[index]) results.push(videos[index]);
  }
  return results;
};

export function createMediaRetrievalUserService({
  repository, resolveCandidateVisuals, getRuntimeStatus = null,
  clipRepository = null, clipProvider = null, clipUserIds = [],
  clipVideoRepository = null, clipAllConsented = false,
}) {
  if (!repository) throw new TypeError("Media retrieval user service requires a repository.");

  const failRun = async ({ userId, agentRunId, error }) => {
    const failureCode =
      typeof error?.code === "string" && Object.hasOwn(MEDIA_RETRIEVAL_ERROR_CONTRACTS, error.code)
        ? error.code
        : "retrieval_repository_write_failed";
    try {
      await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId,
        lifecycleStatus: "failed",
        failureCode,
        eventType: "failed",
      });
    } catch {
      throw new MediaRetrievalServiceError("retrieval_repository_write_failed");
    }
    throw new MediaRetrievalServiceError(failureCode);
  };

  const clipUsers = new Set(clipUserIds);
  if (clipAllConsented && clipUsers.size) {
    throw new TypeError("All-consented CLIP routing requires the unified backend and no pilot list.");
  }
  const inClipScope = userId => clipAllConsented || clipUsers.has(userId);
  const getClipCoverage = async ({ userId, kind }) => {
    if (!inClipScope(userId)) return null;
    try {
      const [images, videos] = await Promise.all([
        kind === "video" ? null : clipRepository.getAccountState({ userId }),
        kind === "image" ? null : clipVideoRepository.getVideoAccountState({ userId }),
      ]);
      const statuses = [images, videos].filter(Boolean);
      return {
        state: statuses[0].state,
        complete: statuses.every(status => status.state === "active" && status.complete),
        indexedAssets: statuses.reduce((sum, status) => sum + status.indexedAssets, 0),
        failedAssets: statuses.reduce((sum, status) => sum + (status.failedAssets || 0), 0),
        totalAssets: statuses.reduce((sum, status) => sum + status.totalAssets, 0),
      };
    } catch {
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
  };

  const ensureRouteEligible = async () => {
    if (typeof getRuntimeStatus !== "function") {
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
    let status;
    try {
      status = await getRuntimeStatus();
    } catch {
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
    if (status?.routeEligibility?.canRouteNewRun !== true) {
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
  };

  const enableMediaRetrieval = async ({ userId, consentVersion, idempotencyKey }) => {
    if (!inClipScope(userId)) throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    await ensureRouteEligible();
    if (consentVersion !== MEDIA_RETRIEVAL_CONSENT_VERSION) {
      throw new MediaRetrievalServiceError("retrieval_consent_required");
    }
    const created = await repository.createOrGetMediaRetrievalRun({
      userId,
      runType: "media-index",
      idempotencyKey,
      confirmed: true,
      inputSummary: {
        operation: "enable",
        requestHash: operationRequestHash({ operation: "enable", consentVersion }),
      },
    });
    if (created.reused) {
      return { agentRunId: created.run.id, lifecycleStatus: created.run.lifecycleStatus, reused: true };
    }
    try {
      await repository.enableMediaRetrievalProfile({
        userId,
        consentVersion,
        agentRunId: created.run.id,
      });
      const images = await clipRepository.startBackfill({ userId, allowRestart: false });
      const videos = await clipVideoRepository.getVideoAccountState({ userId });
      const backfill = {
        totalAssets: images.totalAssets + videos.totalAssets,
        enqueued: 0,
        reused: images.indexedAssets + videos.indexedAssets,
      };
      const lifecycleStatus = "succeeded";
      await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId: created.run.id,
        lifecycleStatus,
        eventType: "completed",
        payload: backfill,
      });
      return {
        agentRunId: created.run.id,
        lifecycleStatus,
        backfill,
        reused: false,
      };
    } catch (error) {
      return failRun({ userId, agentRunId: created.run.id, error });
    }
  };

  const getMediaRetrievalStatus = async ({ userId, kind = null }) => {
    const clipAccount = await getClipCoverage({ userId, kind });
    const status = await repository.getMediaRetrievalStatusForUser({ userId });
    const clipComplete = clipAccount?.state === "active" && clipAccount.complete;
    let publicAvailability = null;
    if (typeof getRuntimeStatus === "function" && clipComplete) {
      try {
        publicAvailability = (await getRuntimeStatus())?.publicAvailability;
      } catch {
        publicAvailability = null;
      }
    }
    const indexRuns = status.recentRuns.filter((run) => ["media-index", "media-reindex"].includes(run.runType));
    const currentBackfill =
      indexRuns.find((run) => !["succeeded", "failed", "cancelled", "blocked"].includes(run.lifecycleStatus)) || indexRuns[0] || null;
    return {
      enabled: status.profile?.indexState === "enabled",
      consentVersion: status.profile?.consentVersion || null,
      backfill: clipAccount ? {
        agentRunId: null,
        lifecycleStatus: clipComplete ? "succeeded" : clipAccount.state === "rolled-back" ? "blocked"
          : status.profile?.indexState === "enabled" ? "running" : "idle",
        indexedAssets: clipAccount.indexedAssets,
        skippedAssets: clipAccount.failedAssets,
        totalAssets: clipAccount.totalAssets,
      } : {
        agentRunId: currentBackfill?.id || null,
        lifecycleStatus: currentBackfill?.lifecycleStatus || "idle",
        indexedAssets: 0,
        skippedAssets: 0,
        totalAssets: 0,
      },
      quota: {
        dailyRemaining: status.limits?.userDailyRequestLimit == null
          ? null
          : Math.max(0, Number(status.limits.userDailyRequestLimit) - Number(status.quota.action_count || 0)),
        monthlyRemainingFen: status.limits?.userMonthlyBudgetFen == null
          ? null
          : Math.max(0, Number(status.limits.userMonthlyBudgetFen) - Number(status.quota.monthly_committed_fen || 0)),
      },
      availability: publicAvailability || {
        state: "temporarily-unavailable",
        canStartRun: false,
        reasonCodes: ["not-ready"],
      },
      recentRuns: status.recentRuns,
    };
  };

  const searchMediaMetadata = async ({
    userId, query, field, kind = null, albumId = null, limit = 10, idempotencyKey,
  }) => {
    const initialIndexEpoch = profileEpoch(await enabledProfile(repository, userId));
    const method = OWNED_MEDIA_METADATA_METHOD;
    const search = { userId, query, field, kind, albumId, limit };
    const created = await repository.createOrGetMediaRetrievalRun({
      userId, runType: "media-search", idempotencyKey,
      inputSummary: {
        operation: "search-metadata", kind: kind || "all", method,
        requestHash: operationRequestHash({ method, query, field, kind, albumId, limit, indexEpoch: initialIndexEpoch }),
      },
    }).catch(error => { throw new MediaRetrievalServiceError(canonicalProviderFailureCode(error?.code)); });
    const agentRunId = created.run.id;
    if (created.reused) {
      const replay = await repository.getMediaRetrievalSearchResponse({ userId, agentRunId, albumId });
      if (profileEpoch(await enabledProfile(repository, userId)) !== initialIndexEpoch) {
        throw new MediaRetrievalServiceError("retrieval_purge_incomplete");
      }
      if (replay) return replay;
      if (["failed", "blocked", "cancelled"].includes(created.run.lifecycleStatus)) {
        throw new MediaRetrievalServiceError(canonicalProviderFailureCode(created.run.failureCode));
      }
      throw new MediaRetrievalServiceError(created.run.lifecycleStatus === "succeeded"
        ? "retrieval_repository_write_failed" : "retrieval_request_in_progress");
    }
    try {
      const matches = await searchOwnedAlbumMediaMetadata(search, { includeVersions: true });
      const response = projectMediaRetrievalSearchResponse({
        agentRunId, method, lifecycleStatus: "succeeded",
        results: matches.map(match => ({ ...match, matchReasons: [`metadata-${field}`] })),
      });
      const completed = await repository.transitionMediaRetrievalRun({
        userId, agentRunId, lifecycleStatus: "succeeded", eventType: "completed", searchIndexEpoch: initialIndexEpoch,
        assertSearchCurrent: async connection => {
          const current = await searchOwnedAlbumMediaMetadata(search, {
            query: connection.query, lockMatches: true, includeVersions: true,
          });
          if (JSON.stringify(matches) !== JSON.stringify(current)) {
            throw new MediaRetrievalServiceError("retrieval_service_unavailable");
          }
        },
        payload: {
          searchResponse: response,
          matchedMediaVersions: Object.fromEntries(matches.map(match => [match.mediaAssetId, match.metadataVersion])),
          ...(albumId ? { matchedAlbumId: albumId } : {}),
        },
      });
      if (!completed) throw new MediaRetrievalServiceError("retrieval_repository_write_failed");
      return response;
    } catch (error) {
      return failRun({ userId, agentRunId, error });
    }
  };

  const searchMediaRetrieval = async ({
    userId,
    query,
    kind = null,
    albumId = null,
    limit = 10,
    idempotencyKey,
    beforeModelCall = null,
    afterModelCall = null,
  }) => {
    const clipAccount = await getClipCoverage({ userId, kind });
    const initialProfile = await enabledProfile(repository, userId);
    const initialIndexEpoch = profileEpoch(initialProfile);
    if (clipAccount?.state !== "active" || !clipAccount.complete || !clipProvider) {
      throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    }
    await ensureRouteEligible();
    const imageClip = kind !== "video";
    const videoClip = kind !== "image";
    const mixedClip = imageClip && videoClip;
    const method = mixedClip ? CLIP_MIXED_METHOD : videoClip ? CLIP_VIDEO_METHOD : CLIP_IMAGE_METHOD;
    const resultLimit = Math.min(20, Math.max(1, Math.trunc(Number(limit)) || 10));
    const assertSearchStillAuthorized = async () => {
      const currentProfile = await enabledProfile(repository, userId);
      if (profileEpoch(currentProfile) !== initialIndexEpoch) {
        throw new MediaRetrievalServiceError("retrieval_purge_incomplete");
      }
      const coverage = await getClipCoverage({ userId, kind });
      if (coverage?.state !== "active" || !coverage.complete) {
        throw new MediaRetrievalServiceError("retrieval_service_unavailable");
      }
    };
    const created = await repository.createOrGetMediaRetrievalRun({
      userId,
      runType: "media-search",
      idempotencyKey,
      inputSummary: {
        operation: "search",
        kind: kind || "all",
        method,
        requestHash: operationRequestHash({
          operation: "search",
          query: String(query || "").trim(),
          kind: kind || null,
          albumId: albumId || null,
          limit: Number(limit),
          indexEpoch: initialIndexEpoch,
          method,
          ...(mixedClip ? { videoMethod: CLIP_VIDEO_METHOD } : {}),
        }),
      },
    });
    if (created.reused) {
      const replay = await repository.getMediaRetrievalSearchResponse({
        userId,
        agentRunId: created.run.id,
        albumId,
      });
      if (replay) {
        await assertSearchStillAuthorized();
        return replay;
      }
      if (["failed", "blocked", "cancelled"].includes(created.run.lifecycleStatus)) {
        throw new MediaRetrievalServiceError(
          canonicalProviderFailureCode(created.run.failureCode),
        );
      }
      if (created.run.lifecycleStatus === "succeeded") {
        throw new MediaRetrievalServiceError("retrieval_repository_write_failed");
      }
      throw new MediaRetrievalServiceError("retrieval_request_in_progress");
    }
    const run = { ...created.run, userId };
    let terminalRecorded = false;
    const finishBlockedSearch = async (failureCode) => {
      await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId: run.id,
        lifecycleStatus: "blocked",
        failureCode,
        eventType: "blocked",
      });
      terminalRecorded = true;
      throw new MediaRetrievalServiceError(failureCode);
    };

    try {
      const running = await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId: run.id,
        lifecycleStatus: "running",
        eventType: "searching",
      });
      if (!running) throw new MediaRetrievalServiceError("retrieval_repository_write_failed");
      const parsed = await reserveAndCall({
        repository,
        run,
        operation: "query-parse",
        countUserAction: true,
        assertAuthorized: assertSearchStillAuthorized, beforeModelCall, afterModelCall,
        invoke: (reservation, onModelResponse) => clipProvider.parseRetrievalQuery({
          query, traceId: run.traceId, reservation, onModelResponse,
        }),
      });
      if (parsed.blocked) await finishBlockedSearch(parsed.failureCode || "retrieval_service_unavailable");
      const embeddingInput = buildVisualEmbeddingInput({ rawQuery: query, candidate: parsed.value });
      // The local vector indexes have no owner captions, tags or OCR evidence.
      if (embeddingInput.mode !== "semantic" || embeddingInput.identityTerms.length) {
        await finishBlockedSearch("retrieval_policy_unverifiable");
      }
      await assertSearchStillAuthorized();
      let clipEmbedding;
      try {
        clipEmbedding = await clipProvider.embedText({ input: toProviderVisualEmbeddingInput(embeddingInput) });
      } catch (error) {
        await finishBlockedSearch(canonicalProviderFailureCode(error?.code));
      }
      await assertSearchStillAuthorized();
      const clipInput = { userId, albumId, vector: clipEmbedding, limit: CLIP_CANDIDATE_LIMIT };
      const [imageSearch, videoSearch] = await Promise.all([
        imageClip ? clipRepository.searchImageSegments(clipInput) : null,
        videoClip ? clipVideoRepository.searchVideoSegments(clipInput) : null,
      ]);
      if ((imageClip && imageSearch.state !== "ready") || (videoClip && videoSearch.state !== "ready")) {
        await finishBlockedSearch("retrieval_service_unavailable");
      }
      const assertClipCandidatesCurrent = async connection => {
        // Lock all sources before either repository takes shared account
        // controls. An indexing worker can already hold one of these sources.
        if (connection && imageClip && videoClip) {
          if (albumId) await connection.query(
            "SELECT 1 FROM station_albums WHERE id = ? AND user_id = ? FOR SHARE", [albumId, userId],
          );
          const ids = [...new Set([...imageSearch.candidates, ...videoSearch.candidates]
            .map(candidate => candidate.mediaAssetId))];
          if (ids.length) await connection.query(
            `SELECT id FROM station_media_assets WHERE user_id = ? AND id = ANY(?::char(36)[])
              ORDER BY id FOR SHARE`, [userId, ids],
          );
        }
        if (videoClip) await clipVideoRepository.assertCurrentVideoSearch({
          userId, albumId, candidates: videoSearch.candidates, connection,
        });
        if (imageClip) await clipRepository.assertCurrentSearch({
          userId, albumId, candidates: imageSearch.candidates, connection,
        });
      };
      const assertVisualSearchAuthorized = async () => {
        await assertSearchStillAuthorized();
        await assertClipCandidatesCurrent();
      };

      const loadVisuals = candidates => {
        if (typeof resolveCandidateVisuals !== "function") {
          throw new MediaRetrievalServiceError("retrieval_service_unavailable");
        }
        return resolveCandidateVisuals({
          userId, indexEpoch: initialIndexEpoch, candidates,
          assertAuthorized: assertVisualSearchAuthorized,
        });
      };
      const invokeReranker = async ({ candidates, assertCurrent }) => {
        const reranked = await reserveAndCall({
          repository, run, operation: "query-rerank", countUserAction: false,
          assertAuthorized: assertCurrent, beforeModelCall, afterModelCall,
          invoke: (reservation, onModelResponse) => clipProvider.rerankMediaCandidates({
            query: embeddingInput.semanticText, visualConstraints: embeddingInput.visualConstraints,
            candidates, reservation, onModelResponse,
          }),
        });
        if (reranked.blocked) await finishBlockedSearch(reranked.failureCode);
        return reranked.value;
      };

      const reviewClipCandidates = candidates => candidates?.length
        ? rerankMediaRetrievalVisualCandidates({
          candidates,
          visualConstraints: embeddingInput.visualConstraints,
          resultLimit,
          resolveBatch: loadVisuals,
          invoke: (batch, { assertCurrent }) => invokeReranker({
            candidates: batch, assertCurrent,
          }),
        })
        : [];
      const imageResults = await reviewClipCandidates(imageSearch?.candidates);
      const videoResults = await reviewClipCandidates(videoSearch?.candidates);
      await assertVisualSearchAuthorized();
      const rankedResults = mixedClip ? mergeMediaKinds(imageResults, videoResults) : videoClip ? videoResults : imageResults;
      const response = projectMediaRetrievalSearchResponse({
        agentRunId: run.id,
        lifecycleStatus: "succeeded",
        method,
        results: toPublicResults(rankedResults.slice(0, resultLimit)),
      });
      const completed = await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId: run.id,
        lifecycleStatus: "succeeded",
        failureCode: null,
        eventType: "completed",
        searchIndexEpoch: initialIndexEpoch,
        assertSearchCurrent: assertClipCandidatesCurrent,
        payload: { searchResponse: response },
      });
      if (!completed) throw new MediaRetrievalServiceError("retrieval_repository_write_failed");
      terminalRecorded = true;
      return response;
    } catch (error) {
      if (terminalRecorded) throw error;
      if (error instanceof WorkspaceModelHookError) {
        try {
          await repository.transitionMediaRetrievalRun({ userId, agentRunId: run.id,
            lifecycleStatus: "failed", failureCode: "retrieval_service_unavailable", eventType: "failed" });
        } catch {
          // The workspace owns its failure semantics even if recording the
          // independent retrieval run failure also cannot complete.
        }
        throw error.cause;
      }
      return failRun({ userId, agentRunId: run.id, error });
    }
  };

  const reindexClipAssets = async ({ userId, mediaAssetIds }) => {
    if (mediaAssetIds.length) {
      throw new MediaRetrievalServiceError("retrieval_request_invalid");
    }
    const images = await clipRepository.startBackfill({ userId, allowRestart: false });
    if (images.state === "rolled-back") throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    const videos = await clipVideoRepository.resetVideoBackfill({ userId });
    return { totalAssets: images.totalAssets + videos.totalAssets,
      enqueued: 0, reused: images.indexedAssets + videos.indexedAssets };
  };

  const requestMediaRetrievalReindex = async ({ userId, scope, mediaAssetIds, idempotencyKey }) => {
    if (!inClipScope(userId)) throw new MediaRetrievalServiceError("retrieval_service_unavailable");
    await ensureRouteEligible();
    await enabledProfile(repository, userId);
    const created = await repository.createOrGetMediaRetrievalRun({
      userId,
      runType: "media-reindex",
      idempotencyKey,
      confirmed: true,
      inputSummary: {
        operation: "reindex",
        scope,
        requestedAssetCount: mediaAssetIds.length,
        requestHash: operationRequestHash({
          operation: "reindex",
          scope,
          mediaAssetIds: [...new Set(mediaAssetIds)].sort(),
        }),
      },
    });
    if (created.reused) {
      return { agentRunId: created.run.id, lifecycleStatus: created.run.lifecycleStatus, reused: true };
    }
    try {
      const jobs = await reindexClipAssets({ userId, mediaAssetIds });
      const lifecycleStatus = "succeeded";
      await repository.transitionMediaRetrievalRun({
        userId,
        agentRunId: created.run.id,
        lifecycleStatus,
        eventType: "completed",
        payload: jobs,
      });
      return { agentRunId: created.run.id, lifecycleStatus, jobs, reused: false };
    } catch (error) {
      return failRun({ userId, agentRunId: created.run.id, error });
    }
  };

  const deleteMediaRetrievalIndex = async ({ userId, idempotencyKey }) => {
    const created = await repository.createOrGetMediaRetrievalRun({
      userId,
      runType: "media-purge",
      idempotencyKey,
      confirmed: true,
      inputSummary: {
        operation: "delete-index",
        requestHash: operationRequestHash({ operation: "delete-index" }),
      },
    });
    if (created.reused) {
      return { agentRunId: created.run.id, lifecycleStatus: created.run.lifecycleStatus, reused: true };
    }
    try {
      const job = await repository.beginIndexPurge({ userId, agentRunId: created.run.id });
      await repository.appendAgentRunEvent({
        userId,
        agentRunId: created.run.id,
        lifecycleStatus: "queued",
        eventType: "queued",
        deliveryKey: `queued:${created.run.id}`,
        payload: { jobType: job.jobType },
      });
      return { agentRunId: created.run.id, lifecycleStatus: "queued", reused: false };
    } catch (error) {
      return failRun({ userId, agentRunId: created.run.id, error });
    }
  };

  const enqueueUploadedMediaAsset = async ({ userId, kind = null }) => {
    if (!inClipScope(userId) || !clipProvider) {
      return { queued: false, reasonCode: "retrieval_not_enabled" };
    }
    try {
      const clipAccount = await clipRepository.getAccountState({ userId });
      if (!["building", "active"].includes(clipAccount.state)
        && !(clipAllConsented && clipAccount.awaitingEnrollment)) {
        return { queued: false, reasonCode: "retrieval_not_enabled" };
      }
      await ensureRouteEligible();
      // The Worker discovers eligible assets from uploaded rows.
      return { queued: true, method: kind === "video" ? CLIP_VIDEO_METHOD : CLIP_IMAGE_METHOD };
    } catch (error) {
      return { queued: false, reasonCode: error?.code || "retrieval_service_unavailable" };
    }
  };

  const getAgentRunEvents = async ({ userId, agentRunId, afterSequence }) => {
    const run = await repository.getAgentRunForUser({ userId, agentRunId });
    if (!run) throw new MediaRetrievalServiceError("run_not_found");
    return {
      run,
      events: await repository.listAgentRunEventsForUser({ userId, agentRunId, afterSequence }),
    };
  };

  return {
    enableMediaRetrieval,
    getMediaRetrievalStatus,
    searchMediaRetrieval,
    searchMediaMetadata,
    requestMediaRetrievalReindex,
    deleteMediaRetrievalIndex,
    enqueueUploadedMediaAsset,
    getAgentRunEvents,
  };
}

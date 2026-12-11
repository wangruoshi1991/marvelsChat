import { listAgents } from "../../../agents/registry.js";
import { listRegisteredAgentsWithCatalogue } from "../agent-catalog-repository.js";
import { aiClientContracts } from "../ai-client-contract.js";
import { publicMessagesByThread } from "../public-message.js";
import { config } from "../config.js";
import { chatImageAIAvailable } from "../agent-runtime.js";
import { checkDatabase } from "../db.js";
import { HttpError } from "../http-error.js";
import { createRateLimitMiddleware } from "../rate-limit-service.js";
import { chatHistoryMode, listWindowedMessagesForThreads } from "../chat-message-history.js";
import { openChatSyncCursor, readChatSyncPage } from "../chat-sync-repository.js";
import {
  createUsageEvent,
  getBootstrapForUser,
  getAgentContextForUser,
  hashRequestIp,
  listNotificationsForUser,
  unreadNotificationCount,
  parseAiIdFromScanPayload,
  resolveAgentGrantedScopes,
  updateUserPresenceMode,
} from "../repositories.js";
import {
  listDeletedMessageIdsForUserSince,
  listMessagesForThreads,
  listThreadIdsUpdatedSince,
  listThreadsForUser,
  messagesInThreadHistory,
} from "../message-repository.js";
import { buildPublicStationView } from "../public-station-service.js";
import { getPublicProfileByFriendCode } from "../station-profile-repository.js";
import {
  clearSearchHistory,
  deleteSearchHistoryItem,
  listSearchHistory,
  saveSearchHistory,
  searchPublicProfiles,
} from "../search-repository.js";
import {
  getProfileForUser,
  getPublicProfileByAiId,
  getStationContentForViewer,
} from "../station-repository.js";
import {
  aiIdSchema,
  agentAccessSchema,
  friendCodeSearchSchema,
  presenceSchema,
  scanPayloadSchema,
  incrementalSyncSchema,
  searchHistoryParamsSchema,
  searchHistorySchema,
  searchUsersSchema,
} from "../schemas.js";
import { getPublishedProductCatalog } from "../product-catalog-projection.js";
import { agentPublishingService } from "../agent-publishing-service.js";
import { withUserAgentPresentation } from "../agent-user-presentation.js";

function publicThreadHistories(threads, messagesByThread) {
  const threadsById = new Map(threads.map((thread) => [thread.id, thread]));
  return publicMessagesByThread(Object.fromEntries(
    Object.entries(messagesByThread).flatMap(([threadId, messages]) => {
      const thread = threadsById.get(threadId);
      return thread ? [[threadId, messagesInThreadHistory(thread, messages)]] : [];
    }),
  ));
}

export function registerAppRoutes(
  app,
  {
    authenticate,
    asyncHandler,
    getOnlineUserIds,
    sendPresenceChanged,
    checkDatabaseStatus = checkDatabase,
    getAITaskWorkerStatus = null,
    getMediaRetrievalRuntimeStatus = null,
    getBootstrap = getBootstrapForUser,
    resolveRegisteredAgents = null,
    getPublishedCatalog = getPublishedProductCatalog,
    setAgentProductAccess = agentPublishingService.setAgentAccessThroughProduct,
    getAgentContext = getAgentContextForUser,
    listUpdatedThreadIds = listThreadIdsUpdatedSince,
    listUserThreads = listThreadsForUser,
    listUserMessages = listMessagesForThreads,
    listWindowedUserMessages = listWindowedMessagesForThreads,
    listDeletedUserMessages = listDeletedMessageIdsForUserSince,
    openOrdinaryChatSyncCursor = openChatSyncCursor,
    readOrdinaryChatSyncPage = readChatSyncPage,
    listUserNotifications = listNotificationsForUser,
    getUnreadNotices = unreadNotificationCount,
    chatMessageText = { translate: false, transcribe: false },
    getChatVoiceCalls = () => undefined,
  },
) {
  const searchUserLimit = createRateLimitMiddleware({
    action: "search.users",
    limit: 20,
    windowMs: 60_000,
  });
  const scanResolveLimit = createRateLimitMiddleware({
    action: "scan.resolve",
    limit: 10,
    windowMs: 60_000,
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      app: "marvelsChat",
      service: "miaoxun-backend",
    });
  });

  app.get(
    "/api/ready",
    asyncHandler(async (_req, res) => {
      const database = await checkDatabaseStatus();
      const [aiTaskWorker, mediaRetrievalWorker] = await Promise.all([
        getAITaskWorkerStatus ? getAITaskWorkerStatus() : null,
        getMediaRetrievalRuntimeStatus ? getMediaRetrievalRuntimeStatus() : null,
      ]);
      const aiReady = !getAITaskWorkerStatus || aiTaskWorker?.state === "ready";
      // The media retrieval feature may be explicitly disabled while its
      // worker remains a healthy process. That optional capability must not
      // take the whole API out of readiness. A stopped worker must still make
      // readiness fail so the deployment does not advertise a dead worker.
      const mediaReady = !getMediaRetrievalRuntimeStatus ||
        mediaRetrievalWorker?.liveness?.state === "healthy";
      const ready = database.configured && database.connected && database.migrationsCurrent && aiReady && mediaReady;
      res.status(ready ? 200 : 503).json({
        ok: ready,
        app: "marvelsChat",
        service: "miaoxun-backend",
        dependencies: {
          database: {
            configured: database.configured,
            connected: database.connected,
            migrationsCurrent: Boolean(database.migrationsCurrent),
          },
          ...(getAITaskWorkerStatus ? { aiTaskWorker: {
            state: aiTaskWorker?.state || "unavailable",
            capabilities: Array.isArray(aiTaskWorker?.capabilities) ? aiTaskWorker.capabilities : [],
            ready: aiReady,
          } } : {}),
          ...(getMediaRetrievalRuntimeStatus ? { mediaRetrievalWorker: {
            state: mediaRetrievalWorker?.liveness?.state || "unknown",
            readiness: mediaRetrievalWorker?.readiness?.state || "not-ready",
            ready: mediaReady,
          } } : {}),
        },
      });
    }),
  );

  app.get(
    "/api/agents",
    asyncHandler(async (_req, res) => {
      const registered = await listAgents();
      const catalog = await getPublishedCatalog();
      const agents = withUserAgentPresentation(await listRegisteredAgentsWithCatalogue(registered), catalog);
      res.json({ data: agents.filter((agent) => agent.published === true) });
    }),
  );

  app.patch(
    "/api/me/presence",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = presenceSchema.parse(req.body);
      const user = await updateUserPresenceMode(req.user.id, body.presenceMode);
      req.user.presenceMode = user.presenceMode;
      await createUsageEvent({
        userId: req.user.id,
        eventType: "profile.presence.update",
        targetType: "user",
        targetId: req.user.id,
        payload: { presenceMode: user.presenceMode },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      await sendPresenceChanged(req.user.id, "mode_changed");
      res.json({ data: user });
    }),
  );

  app.get(
    "/api/app/bootstrap",
    authenticate,
    asyncHandler(async (req, res) => {
      const windowed = chatHistoryMode.parse(req.query?.history) === "windowed";
      // The cursor must precede the bootstrap reads so a concurrent commit
      // can still be reconciled from the authoritative initial window.
      const chatSyncCursor = windowed && req.query?.chatSync === "1" && config.db.configured
        ? await openOrdinaryChatSyncCursor(req.user.id) : null;
      const sourceAgents = resolveRegisteredAgents
        ? await resolveRegisteredAgents()
        : getBootstrap === getBootstrapForUser
        ? await listRegisteredAgentsWithCatalogue(await listAgents())
        : await listAgents();
      const catalog = await getPublishedCatalog(req.user.id);
      const allRegisteredAgents = withUserAgentPresentation(sourceAgents, catalog);
      const registeredAgents = allRegisteredAgents.filter(
        (agent) => agent.published === true,
      );
      const data = await getBootstrap(
        req.user,
        registeredAgents,
        getOnlineUserIds(),
        allRegisteredAgents,
        windowed,
      );
      if (data.agents?.owned && Array.isArray(data.agents.registered)) {
        const ownedKeys = new Set(data.agents.owned.map((agent) => agent.id));
        data.agents.registered = allRegisteredAgents.filter(
          (agent) => agent.published === true || ownedKeys.has(agent.key),
        );
      }
      res.json({
        data: {
          ...data,
          ...(chatSyncCursor ? { chatSyncCursor } : {}),
          messagesByThread: publicThreadHistories(data.threads, data.messagesByThread),
          contracts: aiClientContracts,
          albumChangesEnabled: config.albumChangesEnabled,
          chatMessageText,
          chatVoiceCalls: getChatVoiceCalls(),
          chatVideoEnabled: true,
          chatLocationEnabled: true,
          chatOriginalImageEnabled: true,
          chatImageAIEnabled: chatImageAIAvailable(),
          chatBatchDeleteEnabled: true,
          chatMergedForwardEnabled: true,
          chatTypingEnabled: true,
          chatThreadManagementEnabled: true,
          chatHistoryPaginationEnabled: true,
          chatHistoryFiltersEnabled: true,
          chatImageHistoryEnabled: true,
          chatGroupManagementEnabled: true,
          chatGroupMemberMuteEnabled: config.db.configured,
          chatGroupModeratedRecallEnabled: config.db.configured,
          chatGroupJoinApprovalEnabled: config.db.configured,
          chatGroupJoinTaskApprovalsEnabled: config.db.configured,
          chatGroupJoinTaskResultsEnabled: config.db.configured,
          chatGroupMentionsEnabled: config.db.configured,
          chatGroupMentionAllEnabled: config.db.configured,
          chatGroupUnreadMentionNavigationEnabled: config.db.configured,
          chatGroupMessagePinEnabled: config.db.configured,
          chatGroupAnnouncementReadEnabled: config.db.configured,
          chatMessageReceipts: { directDelivery: 1, readDisclosure: false },
          ...(config.db.configured ? { chatGroupMessageReceipts: { version: 1 } } : {}),
          products: catalog.products,
          entitlements: catalog.entitlements,
          catalogRevision: catalog.catalogRevision,
          catalogStatus: catalog.catalogStatus,
          ...(catalog.catalogError ? { catalogError: catalog.catalogError } : {}),
        },
      });
    }),
  );

  app.get(
    "/api/app/sync",
    authenticate,
    asyncHandler(async (req, res) => {
      const { updatedAfter } = incrementalSyncSchema.parse(req.query);
      const windowed = chatHistoryMode.parse(req.query?.history) === "windowed";
      const pagedChat = windowed && req.query?.chatSync === "1" && config.db.configured;
      // Capture the cursor before database reads. Changes committed while this
      // snapshot is being assembled must remain eligible for the next sync.
      const serverTime = new Date().toISOString();
      const sourceAgents = resolveRegisteredAgents
        ? await resolveRegisteredAgents()
        : await listRegisteredAgentsWithCatalogue(await listAgents());
      const catalog = await getPublishedCatalog(req.user.id);
      const allRegisteredAgents = withUserAgentPresentation(sourceAgents, catalog);
      const registeredAgents = allRegisteredAgents.filter((agent) => agent.published === true);
      const onlineUserIds = getOnlineUserIds();
      const context = await getAgentContext(
        req.user,
        registeredAgents,
        allRegisteredAgents,
      );
      const [updatedThreadIds, deletedMessageIdsByThread] = await Promise.all([
        listUpdatedThreadIds(req.user.id, updatedAfter || null),
        // Deletion has a separate timestamp and preserves the conversation's activity.
        pagedChat ? {} : listDeletedUserMessages(req.user.id, updatedAfter),
      ]);
      const threadIds = new Set([...updatedThreadIds, ...Object.keys(deletedMessageIdsByThread)]);
      const selectedMessages = windowed
        ? await listWindowedUserMessages(req.user.id, [...threadIds], updatedAfter, { includeOrdinary: !pagedChat })
        : { messagesByThread: await listUserMessages(req.user.id, [...threadIds]) };
      // Reading history revisions last lets a concurrent clear supersede the
      // selected messages without leaking a previous generation in this response.
      const allThreads = await listUserThreads(req.user.id, onlineUserIds);
      const threads = allThreads.filter((thread) => threadIds.has(thread.id));
      const messagesByThread = publicThreadHistories(threads, selectedMessages.messagesByThread);
      const [notices, unreadNotices] = await Promise.all([
        listUserNotifications(req.user.id),
        getUnreadNotices(req.user.id),
      ]);
      const ownedKeys = new Set(context.ownedAgents.map((agent) => agent.id));
      res.json({
        data: {
          serverTime,
          threads,
          messagesByThread,
          ...(windowed ? {
            updatedMessagesByThread: publicThreadHistories(threads, selectedMessages.updatedMessagesByThread),
          } : {}),
          deletedMessageIdsByThread,
          chatMessageText,
          chatVoiceCalls: getChatVoiceCalls(),
          chatVideoEnabled: true,
          chatLocationEnabled: true,
          chatOriginalImageEnabled: true,
          chatImageAIEnabled: chatImageAIAvailable(),
          chatBatchDeleteEnabled: true,
          chatMergedForwardEnabled: true,
          chatTypingEnabled: true,
          chatThreadManagementEnabled: true,
          chatHistoryPaginationEnabled: true,
          chatHistoryFiltersEnabled: true,
          chatImageHistoryEnabled: true,
          chatGroupManagementEnabled: true,
          chatGroupMemberMuteEnabled: config.db.configured,
          chatGroupModeratedRecallEnabled: config.db.configured,
          chatGroupJoinApprovalEnabled: config.db.configured,
          chatGroupJoinTaskApprovalsEnabled: config.db.configured,
          chatGroupJoinTaskResultsEnabled: config.db.configured,
          chatGroupMentionsEnabled: config.db.configured,
          chatGroupMentionAllEnabled: config.db.configured,
          chatGroupUnreadMentionNavigationEnabled: config.db.configured,
          chatGroupMessagePinEnabled: config.db.configured,
          chatGroupAnnouncementReadEnabled: config.db.configured,
          chatMessageReceipts: { directDelivery: 1, readDisclosure: false },
          ...(config.db.configured ? { chatGroupMessageReceipts: { version: 1 } } : {}),
          notices,
          unreadNoticeCount: unreadNotices,
          agents: {
            registered: allRegisteredAgents.filter((agent) => agent.published === true || ownedKeys.has(agent.key)),
            owned: context.ownedAgents,
          },
          products: catalog.products,
          entitlements: catalog.entitlements,
          catalogRevision: catalog.catalogRevision,
          catalogStatus: catalog.catalogStatus,
        },
      });
    }),
  );

  app.get(
    "/api/app/chat-sync",
    authenticate,
    asyncHandler(async (req, res) => {
      const { threadIds, messagesByThread, updatedMessagesByThread, ...page } =
        await readOrdinaryChatSyncPage(req.user.id, req.query?.cursor);
      // A clear committed during projection can supersede this page's rows.
      const threads = threadIds.length
        ? await listUserThreads(req.user.id, getOnlineUserIds(), threadIds) : [];
      res.set("Cache-Control", "private, no-store").json({ data: {
        ...page,
        threads,
        messagesByThread: publicThreadHistories(threads, messagesByThread),
        updatedMessagesByThread: publicThreadHistories(threads, updatedMessagesByThread),
      } });
    }),
  );

  app.patch(
    "/api/me/agents/:agentId",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = agentAccessSchema.parse(req.body);
      const sourceAgents = await listRegisteredAgentsWithCatalogue(
        await listAgents(),
      );
      const registeredAgents = withUserAgentPresentation(sourceAgents, await getPublishedCatalog(req.user.id));
      const agent = registeredAgents.find(
        (item) => item.key === req.params.agentId,
      );
      if (!agent) throw new HttpError(404, "Agent not found");
      if (body.enabled && agent.published === false) {
        throw new HttpError(409, "Agent 暂未上架，无法添加。", {
          code: "AGENT_NOT_PUBLISHED",
        });
      }
      // Validate scopes before any consent/index side effects.
      if (body.enabled) resolveAgentGrantedScopes(agent, body.grantedScopes);
      if (
        body.albumAIConsentVersion &&
        (agent.key !== "album-manager" || !body.enabled)
      )
        throw new HttpError(400, "相册 AI 授权请求无效。");

      const entitlement = await setAgentProductAccess({
        userId: req.user.id,
        agentKey: agent.key,
        enabled: body.enabled,
        grantedScopes: body.grantedScopes,
        consentVersion: body.albumAIConsentVersion || null,
        productVersionId: body.productVersionId || null,
        idempotencyKey: req.get("Idempotency-Key") || null,
      });
      const updated = {
        id: agent.key,
        name: agent.name,
        description: agent.description || "",
        category: agent.category || "",
        enabled: body.enabled,
        grantedScopes: entitlement.grantedScopes,
        published: agent.published === true,
        identity: agent.identity,
      };

      await createUsageEvent({
        userId: req.user.id,
        eventType: body.enabled ? "agent.enable" : "agent.disable",
        targetType: "agent",
        targetId: agent.key,
        payload: {
          category: agent.category,
          grantedScopes: body.grantedScopes,
        },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });

      res.json({ data: updated, entitlement });
    }),
  );

  app.post(
    "/api/scan/resolve",
    authenticate,
    scanResolveLimit,
    asyncHandler(async (req, res) => {
      const { payload } = scanPayloadSchema.parse(req.body);
      const aiId = parseAiIdFromScanPayload(payload);
      if (!aiId) throw new HttpError(400, "Unsupported scan payload");
      const profile = await getPublicProfileByAiId({
        viewerUserId: req.user.id,
        aiId,
        onlineUserIds: getOnlineUserIds(),
      });
      if (!profile) throw new HttpError(404, "Profile not found");
      await createUsageEvent({
        userId: req.user.id,
        eventType: "scan.resolve",
        targetType: "user",
        targetId: profile.user.id,
        payload: { aiId },
        ipHash: hashRequestIp(req.ip),
        userAgent: req.get("user-agent") || "",
      });
      res.json({ data: profile });
    }),
  );

  app.delete(
    "/api/search/history",
    authenticate,
    asyncHandler(async (req, res) => {
      res.json({ data: await clearSearchHistory(req.user.id) });
    }),
  );

  app.delete(
    "/api/search/history/:historyId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { historyId } = searchHistoryParamsSchema.parse(req.params);
      res.json({
        data: await deleteSearchHistoryItem({
          userId: req.user.id,
          historyId,
        }),
      });
    }),
  );

  app.get(
    "/api/profiles/ai/:aiId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { aiId } = aiIdSchema.parse(req.params);
      const profile = await getPublicProfileByAiId({
        viewerUserId: req.user.id,
        aiId,
        onlineUserIds: getOnlineUserIds(),
      });
      if (!profile) throw new HttpError(404, "Profile not found");
      res.json({ data: profile });
    }),
  );

  app.get(
    "/api/stations/ai/:aiId",
    authenticate,
    asyncHandler(async (req, res) => {
      const { aiId } = aiIdSchema.parse(req.params);
      const publicProfile = await getPublicProfileByAiId({
        viewerUserId: req.user.id,
        aiId,
        onlineUserIds: getOnlineUserIds(),
      });
      if (!publicProfile) throw new HttpError(404, "Profile not found");

      const [ownerProfile, stationContent] = await Promise.all([
        getProfileForUser(publicProfile.user.id),
        getStationContentForViewer({
          ownerUserId: publicProfile.user.id,
          viewerUserId: req.user.id,
        }),
      ]);

      res.json({
        data: buildPublicStationView({
          publicProfile,
          ownerProfile,
          stationContent,
        }),
      });
    }),
  );

  app.get(
    "/api/search/history",
    authenticate,
    asyncHandler(async (req, res) => {
      res.json({ data: await listSearchHistory(req.user.id) });
    }),
  );

  app.post(
    "/api/search/history",
    authenticate,
    asyncHandler(async (req, res) => {
      const body = searchHistorySchema.parse(req.body);
      res.status(201).json({
        data: await saveSearchHistory({
          userId: req.user.id,
          queryText: body.query,
          scope: body.scope,
        }),
      });
    }),
  );

  app.get(
    "/api/search/users",
    authenticate,
    searchUserLimit,
    asyncHandler(async (req, res) => {
      const { query } = searchUsersSchema.parse(req.query);
      res.json({
        data: await searchPublicProfiles({
          viewerUserId: req.user.id,
          queryText: query,
          onlineUserIds: getOnlineUserIds(),
        }),
      });
    }),
  );

  app.get(
    "/api/search/users/by-friend-code",
    authenticate,
    searchUserLimit,
    asyncHandler(async (req, res) => {
      const { friendCode } = friendCodeSearchSchema.parse(req.query);
      const profile = await getPublicProfileByFriendCode({
        viewerUserId: req.user.id,
        friendCode,
        onlineUserIds: getOnlineUserIds(),
      });
      res.set("Cache-Control", "no-store").json({ data: profile });
    }),
  );
}

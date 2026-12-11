import cors from "cors";
import express from "express";
import helmet from "helmet";
import http from "http";
import { authenticate, requireAdmin } from "./auth.js";
import { avatar3dJobRunner } from "./avatar-3d-job-runner.js";
import { registerAvatar3dWebRoutes } from "./avatar-3d-web-service.js";
import { config } from "./config.js";
import { closeDatabase } from "./db.js";
import { createCorsOptionsDelegate } from "./cors-policy.js";
import { HttpError } from "./http-error.js";
import {
  createRequestErrorHandler,
  createRequestObservabilityMiddleware,
} from "./request-observability.js";
import { createRealtimeGateway } from "./realtime-gateway.js";
import { installGracefulShutdown } from "./server-shutdown.js";
import { createTaskRealtimeListener } from "./task-realtime-listener.js";
import { registerAdminRoutes } from "./routes/admin-routes.js";
import { registerAccountRoutes } from "./routes/account-routes.js";
import { registerAgentRunRoutes } from "./routes/agent-run-routes.js";
import { registerAITaskRoutes } from "./routes/ai-task-routes.js";
import { registerAgentWorkspaceRoutes } from "./routes/agent-workspace-routes.js";
import { registerAppRoutes } from "./routes/app-routes.js";
import { registerAuthRoutes } from "./routes/auth-routes.js";
import { registerAvatar3dAppRoutes } from "./routes/avatar-3d-app-routes.js";
import { registerAvatar3dRoutes } from "./routes/avatar-3d-routes.js";
import { registerEventRoutes } from "./routes/event-routes.js";
import { registerMessageRoutes } from "./routes/message-routes.js";
import { registerCustomStickerRoutes } from "./routes/custom-sticker-routes.js";
import { registerChatAttachmentRoutes } from "./routes/chat-attachment-routes.js";
import { registerChatMessageAIRoutes } from "./routes/chat-message-ai-routes.js";
import { registerChatMessageReceiptRoutes } from "./routes/chat-message-receipt-routes.js";
import { registerGroupMessageReceiptRoutes } from "./routes/group-message-receipt-routes.js";
import { registerChatMessageSearchRoutes } from "./routes/chat-message-search-routes.js";
import { registerNotificationRoutes } from "./routes/notification-routes.js";
import { registerSocialRoutes } from "./routes/social-routes.js";
import { registerReportRoutes } from "./routes/report-routes.js";
import { registerStationRoutes } from "./routes/station-routes.js";
import { registerProductRoutes } from "./routes/product-routes.js";
import { registerAgentAvatarRoutes } from "./routes/agent-avatar-routes.js";
import { registerGroupChatRoutes } from "./routes/group-chat-routes.js";
import { registerUIPreferenceRoutes } from "./routes/ui-preference-routes.js";
import { registerChatContentPreviewRoutes } from "./routes/chat-content-preview-routes.js";
import { registerAlbumChangePreviewRoutes } from "./routes/album-change-preview-routes.js";
import { createChatMessageAI } from "./chat-message-ai.js";
import { createVoiceCallService } from "./voice-call-service.js";
import { registerVoiceCallRoutes } from "./routes/voice-call-routes.js";
import { getAITaskWorkerStatus } from "./ai-task-worker-status-repository.js";
import { buildMediaRetrievalRuntimeStatus } from "./media-retrieval-runtime-status.js";

const app = express();
const host = config.host;
const port = config.port;
const server = http.createServer(app);
const chatMessageAI = createChatMessageAI({
  settings: config.chatMessageAI,
  textRuntime: config.newApi,
});

const voiceCalls = createVoiceCallService({ settings: config.chatVoiceCalls });
await voiceCalls.start();

if (config.trustProxyHops > 0) {
  app.set("trust proxy", config.trustProxyHops);
}
app.use(createRequestObservabilityMiddleware());
app.use(helmet());
app.use(cors(createCorsOptionsDelegate({ origin: config.corsOrigin })));
app.use(express.json({ limit: "1mb" }));

const asyncHandler = (handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (error) {
    next(error);
  }
};

const realtimeGateway = createRealtimeGateway(server);
const {
  getOnlineUserIds,
  sendPresenceChanged,
  sendRealtimeToUser,
} = realtimeGateway;
const taskRealtimeListener = createTaskRealtimeListener({
  sendRealtimeToUser,
  setTaskEventsAvailable: realtimeGateway.setTaskEventsAvailable,
});

const sendNotificationChanged = (userId, reason, notification = null) => {
  sendRealtimeToUser(userId, {
    type: "notification.changed",
    reason,
    notificationId: notification?.id || null,
    notificationKind: notification?.kind || null,
    title: notification?.title || null,
    body: notification?.body || null,
  });
};

const sendRelationshipsChanged = (userId, reason) => {
  sendRealtimeToUser(userId, {
    type: "relationships.changed",
    reason,
  });
};

registerAppRoutes(app, {
  authenticate,
  asyncHandler,
  getOnlineUserIds,
  sendPresenceChanged,
  chatMessageText: chatMessageAI.availability,
  getChatVoiceCalls: () => voiceCalls.availability,
  getAITaskWorkerStatus,
  getMediaRetrievalRuntimeStatus: buildMediaRetrievalRuntimeStatus,
});
registerProductRoutes(app, { authenticate, asyncHandler });
registerAgentAvatarRoutes(app, { authenticate, asyncHandler });

registerAuthRoutes(app, { authenticate, asyncHandler });

registerAccountRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser });

registerAvatar3dAppRoutes(app, { authenticate, asyncHandler });

registerAvatar3dRoutes(app, { asyncHandler });

registerAvatar3dWebRoutes(app, { asyncHandler });

registerSocialRoutes(app, {
  authenticate,
  asyncHandler,
  getOnlineUserIds,
  sendNotificationChanged,
  sendRelationshipsChanged,
});
registerReportRoutes(app, { authenticate, asyncHandler });

registerNotificationRoutes(app, {
  authenticate,
  asyncHandler,
  sendNotificationChanged,
});

registerMessageRoutes(app, {
  authenticate,
  asyncHandler,
  getOnlineUserIds,
  sendRealtimeToUser,
});

registerChatAttachmentRoutes(app, { authenticate, asyncHandler });
registerChatMessageAIRoutes(app, { authenticate, asyncHandler, service: chatMessageAI });
registerChatMessageSearchRoutes(app, { authenticate, asyncHandler });
registerChatMessageReceiptRoutes(app, { authenticate, asyncHandler });
registerGroupMessageReceiptRoutes(app, { authenticate, asyncHandler });
registerVoiceCallRoutes(app, { authenticate, asyncHandler, service: voiceCalls });
registerCustomStickerRoutes(app, { authenticate, asyncHandler });
registerGroupChatRoutes(app, { authenticate, asyncHandler, sendRealtimeToUser, sendNotificationChanged });

registerStationRoutes(app, { authenticate, asyncHandler });

registerAgentRunRoutes(app, { authenticate, asyncHandler });
registerAITaskRoutes(app, { authenticate, asyncHandler });
registerAgentWorkspaceRoutes(app, { authenticate, asyncHandler });
registerUIPreferenceRoutes(app, { authenticate, asyncHandler });
registerChatContentPreviewRoutes(app, { authenticate, asyncHandler });
registerAlbumChangePreviewRoutes(app, { authenticate, asyncHandler });

registerEventRoutes(app, { authenticate, asyncHandler });

registerAdminRoutes(app, {
  authenticate,
  asyncHandler,
  requireAdmin,
});

app.use((_req, _res, next) => next(new HttpError(404, "Not Found")));
app.use(createRequestErrorHandler());

installGracefulShutdown({
  server,
  realtimeGateway,
  jobRunner: avatar3dJobRunner,
  closeDatabase: async () => {
    try { await Promise.all([voiceCalls.close(), taskRealtimeListener.close()]); }
    finally { await closeDatabase(); }
  },
  logger: console,
});

server.listen(port, host, () => {
  console.log(`marvelsChat backend listening on http://${host}:${port}`);
  taskRealtimeListener.start();
  avatar3dJobRunner.start();
});

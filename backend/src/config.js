import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { avatar3dCostVersion } from "./avatar-3d-quality.js";
import { isModelQueryConfigured } from "./model-provider-endpoint.js";
import { AGENT_MODEL_ROLE_POLICY, createAgentModelConfig, resolveAgentModelRoute } from "./agent-model-config.js";
import { createAgentWorkspaceConfig } from "./agent-workspace-config.js";
import { createChatAttachmentConfig } from "./chat-attachment-config.js";
import { createVoiceCallConfig } from "./voice-call-config.js";
import {
  MEDIA_RETRIEVAL_LIMITS,
  MEDIA_RETRIEVAL_RUNTIME_LIMITS,
} from "./media-retrieval-constants.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendEnvPath = path.resolve(__dirname, "../.env");

// Isolated local launchers supply a complete environment and must never load
// credentials from the checkout's normal runtime file.
if (process.env.MIAOXUN_DOTENV_ENABLED !== "false") {
  dotenv.config({ path: backendEnvPath });
}

const nodeEnv = process.env.NODE_ENV || "development";
const isProduction = nodeEnv === "production";

const parseBoolean = (value, fallback = false) => {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
};

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseBoundedInteger = ({ env, name, fallback, minimum, maximum, exact = null }) => {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  if (!/^-?\d+$/.test(String(raw).trim())) {
    throw new Error(`${name} must be an integer.`);
  }
  const parsed = Number(raw);
  if (exact !== null && parsed !== exact) {
    throw new Error(`${name} must equal ${exact}.`);
  }
  if (parsed < minimum || parsed > maximum) {
    throw new Error(`${name} must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
};

const parseStrictBoolean = ({ env, name, fallback = false }) => {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const normalized = String(raw).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new Error(`${name} must be a boolean.`);
};

const parseRequiredString = ({ env, name, fallback, maximum = 160 }) => {
  const value = String(env[name] ?? fallback ?? "").trim();
  if (!value || value.length > maximum) {
    throw new Error(`${name} must be a non-empty string up to ${maximum} characters.`);
  }
  return value;
};

const parseMediaRetrievalBaseUrl = (value) => {
  const normalized = String(value || "").trim().replace(/\/+$/, "");
  if (!normalized) return "";
  try {
    const url = new URL(normalized);
    if (
      url.protocol !== "https:"
      || url.search
      || url.hash
      || !url.pathname.endsWith("/api/v1")
    ) {
      throw new Error("invalid");
    }
  } catch {
    throw new Error(
      "MEDIA_RETRIEVAL_DASHSCOPE_API_BASE_URL must be an HTTPS regional or workspace /api/v1 URL.",
    );
  }
  return normalized;
};

export const parseTrustProxyHops = (value, fallback = 0) => {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10) {
    throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 10.");
  }
  return parsed;
};

const avatar3dProviderCallsEnabled = parseBoolean(
  process.env.AVATAR_3D_PROVIDER_CALLS_ENABLED,
  false,
);

const listFromEnv = (value) =>
  String(value || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

export const parseCorsOrigin = (
  value,
  { production = isProduction } = {},
) => {
  if (value === undefined || value === "") {
    if (production) {
      throw new Error("CORS_ORIGIN must be set when NODE_ENV=production.");
    }
    return true;
  }
  const normalized = String(value).trim();
  if (normalized.toLowerCase() === "true") {
    if (production) {
      throw new Error("CORS_ORIGIN must be an explicit origin in production.");
    }
    return true;
  }
  if (normalized.toLowerCase() === "false") return false;

  let origin;
  try {
    const parsed = new URL(normalized);
    if (
      !["http:", "https:"].includes(parsed.protocol)
      || !parsed.hostname
      || parsed.username
      || parsed.password
      || (parsed.pathname && parsed.pathname !== "/")
      || parsed.search
      || parsed.hash
    ) {
      throw new Error("invalid origin");
    }
    origin = parsed.origin;
  } catch {
    throw new Error("CORS_ORIGIN must be one absolute HTTP(S) origin.");
  }
  return origin;
};

export const createMediaRetrievalConfig = (env = process.env) => ({
  enabled: parseStrictBoolean({
    env,
    name: "MEDIA_RETRIEVAL_ENABLED",
    fallback: false,
  }),
  providerCallsEnabled: parseStrictBoolean({
    env,
    name: "MEDIA_RETRIEVAL_PROVIDER_CALLS_ENABLED",
    fallback: false,
  }),
  dashscopeApiKey: String(env.MEDIA_RETRIEVAL_DASHSCOPE_API_KEY || ""),
  dashscopeApiBaseUrl: parseMediaRetrievalBaseUrl(
    env.MEDIA_RETRIEVAL_DASHSCOPE_API_BASE_URL,
  ),
  captionModel: parseRequiredString({
    env,
    name: "MEDIA_RETRIEVAL_CAPTION_MODEL",
    fallback: "qwen3.6-flash",
  }),
  captionModelVersion: parseRequiredString({
    env,
    name: "MEDIA_RETRIEVAL_CAPTION_MODEL_VERSION",
    fallback: String(
      env.MEDIA_RETRIEVAL_CAPTION_MODEL || "qwen3.6-flash",
    ).trim(),
  }),
  embeddingModel: parseRequiredString({
    env,
    name: "MEDIA_RETRIEVAL_EMBEDDING_MODEL",
    fallback: "qwen3-vl-embedding",
  }),
  embeddingModelVersion: parseRequiredString({
    env,
    name: "MEDIA_RETRIEVAL_EMBEDDING_MODEL_VERSION",
    fallback: String(
      env.MEDIA_RETRIEVAL_EMBEDDING_MODEL || "qwen3-vl-embedding",
    ).trim(),
  }),
  embeddingNormalization: parseRequiredString({
    env,
    name: "MEDIA_RETRIEVAL_EMBEDDING_NORMALIZATION",
    fallback: "provider-native-dense-v1",
    maximum: 80,
  }),
  embeddingDimension: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_EMBEDDING_DIMENSION",
    fallback: MEDIA_RETRIEVAL_LIMITS.embeddingDimension,
    minimum: MEDIA_RETRIEVAL_LIMITS.embeddingDimension,
    maximum: MEDIA_RETRIEVAL_LIMITS.embeddingDimension,
    exact: MEDIA_RETRIEVAL_LIMITS.embeddingDimension,
  }),
  maxVideoFrames: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_MAX_VIDEO_FRAMES",
    fallback: MEDIA_RETRIEVAL_LIMITS.maxVideoFrames,
    minimum: 1,
    maximum: MEDIA_RETRIEVAL_LIMITS.maxVideoFrames,
  }),
  workerPollMs: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_WORKER_POLL_MS",
    fallback: 5000,
    minimum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.minWorkerPollMs,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxWorkerPollMs,
  }),
  captionTimeoutMs: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_CAPTION_TIMEOUT_MS",
    fallback: 90000,
    minimum: 10000,
    maximum: 120000,
  }),
  userDailyRequestLimit: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_USER_DAILY_REQUEST_LIMIT",
    fallback: 0,
    minimum: 0,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxUserDailyRequestLimit,
  }),
  userMonthlyBudgetFen: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_USER_MONTHLY_BUDGET_FEN",
    fallback: 0,
    minimum: 0,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxUserMonthlyBudgetFen,
  }),
  globalDailyBudgetFen: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_GLOBAL_DAILY_BUDGET_FEN",
    fallback: 0,
    minimum: 0,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxGlobalDailyBudgetFen,
  }),
  captionReserveFen: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_CAPTION_RESERVE_FEN",
    fallback: 0,
    minimum: 0,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxProviderCallReservationFen,
  }),
  embeddingReserveFen: parseBoundedInteger({
    env,
    name: "MEDIA_RETRIEVAL_EMBEDDING_RESERVE_FEN",
    fallback: 0,
    minimum: 0,
    maximum: MEDIA_RETRIEVAL_RUNTIME_LIMITS.maxProviderCallReservationFen,
  }),
});

export const createMediaGenerationConfig = (env = process.env) => {
  const apiBaseUrl = String(env.MEDIA_GENERATION_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (apiBaseUrl) {
    try {
      const url = new URL(apiBaseUrl);
      if (url.protocol !== "https:" || !url.hostname || url.username || url.password || apiBaseUrl.includes("?") || apiBaseUrl.includes("#")) {
        throw new Error("invalid");
      }
    } catch {
      throw new Error("MEDIA_GENERATION_API_BASE_URL must be an HTTPS URL without credentials, query or fragment.");
    }
  }
  const provider = String(env.MEDIA_GENERATION_PROVIDER || "").trim();
  if (provider && !/^[a-z][a-z0-9-]{0,79}$/.test(provider)) {
    throw new Error("MEDIA_GENERATION_PROVIDER must be a valid provider identifier.");
  }
  return {
    enabled: parseStrictBoolean({ env, name: "MEDIA_GENERATION_ENABLED", fallback: false }),
    provider,
    apiBaseUrl,
    apiKey: String(env.MEDIA_GENERATION_API_KEY || "").trim(),
    imageModel: String(env.MEDIA_GENERATION_IMAGE_MODEL || "").trim(),
    timeoutMs: parseBoundedInteger({ env, name: "MEDIA_GENERATION_TIMEOUT_MS", fallback: 90000, minimum: 1, maximum: 300000 }),
  };
};

export const getMediaRetrievalConfigStatus = (runtimeConfig) => {
  const retrieval = runtimeConfig?.mediaRetrieval || runtimeConfig;
  const queryRoute = resolveAgentModelRoute(runtimeConfig?.newApi, AGENT_MODEL_ROLE_POLICY.mediaQueryParsing);
  const parserConfigured = isModelQueryConfigured({ ...runtimeConfig?.newApi, model: queryRoute.model });
  const missing = [];
  if (!retrieval?.dashscopeApiKey) missing.push("credentials-not-configured");
  if (!retrieval?.dashscopeApiBaseUrl) missing.push("model-api-not-configured");
  if (!parserConfigured) missing.push("query-model-not-configured");
  if (!retrieval?.enabled) missing.push("feature-disabled");
  if (!retrieval?.providerCallsEnabled) missing.push("provider-calls-disabled");
  return {
    configured: Boolean(
      retrieval?.dashscopeApiKey && retrieval?.dashscopeApiBaseUrl && parserConfigured,
    ),
    enabled: Boolean(retrieval?.enabled),
    providerCallsEnabled: Boolean(retrieval?.providerCallsEnabled),
    missing,
    queryModel: queryRoute.model || null,
    captionModel: retrieval?.captionModel || "qwen3.6-flash",
    captionModelVersion:
      retrieval?.captionModelVersion
      || retrieval?.captionModel
      || "qwen3.6-flash",
    embeddingModel: retrieval?.embeddingModel || "qwen3-vl-embedding",
    embeddingModelVersion:
      retrieval?.embeddingModelVersion
      || retrieval?.embeddingModel
      || "qwen3-vl-embedding",
    embeddingDimension:
      retrieval?.embeddingDimension
      || MEDIA_RETRIEVAL_LIMITS.embeddingDimension,
    embeddingNormalization:
      retrieval?.embeddingNormalization || "provider-native-dense-v1",
    maxVideoFrames:
      retrieval?.maxVideoFrames || MEDIA_RETRIEVAL_LIMITS.maxVideoFrames,
    userDailyRequestLimit: retrieval?.userDailyRequestLimit || 0,
    userMonthlyBudgetFen: retrieval?.userMonthlyBudgetFen || 0,
    globalDailyBudgetFen: retrieval?.globalDailyBudgetFen || 0,
  };
};

const databaseUrl = process.env.DATABASE_URL || "";
const defaultAdminEnabled = parseBoolean(process.env.DEFAULT_ADMIN_ENABLED, false);
const defaultAdminPassword = process.env.DEFAULT_ADMIN_PASSWORD || "";
const adminEmails = listFromEnv(process.env.ADMIN_EMAILS);
const createFirstUserAsAdmin = parseBoolean(
  process.env.CREATE_FIRST_USER_AS_ADMIN,
  !isProduction,
);
const hasPostgresConfig = Boolean(
  databaseUrl ||
    (process.env.POSTGRES_HOST && process.env.POSTGRES_USER && process.env.POSTGRES_DATABASE),
);

if (defaultAdminEnabled && !defaultAdminPassword) {
  throw new Error("DEFAULT_ADMIN_PASSWORD must be set when default admin is enabled.");
}

export function validateAdminBootstrapConfig({
  production,
  allowedEmails,
  firstUserIsAdmin,
  defaultAccountEnabled,
  defaultAccountPassword,
}) {
  if (!production) return;
  if (firstUserIsAdmin) {
    throw new Error("CREATE_FIRST_USER_AS_ADMIN must be false in production.");
  }
  if (allowedEmails.length > 0) {
    throw new Error(
      "ADMIN_EMAILS cannot grant roles before contact verification is implemented.",
    );
  }
  if (
    defaultAccountEnabled
    && (
      defaultAccountPassword.length < 16
      || /^(change|password|admin|miaoxun)/i.test(defaultAccountPassword)
    )
  ) {
    throw new Error(
      "DEFAULT_ADMIN_PASSWORD must be a non-placeholder value of at least 16 characters.",
    );
  }
}

validateAdminBootstrapConfig({
  production: isProduction,
  allowedEmails: adminEmails,
  firstUserIsAdmin: createFirstUserAsAdmin,
  defaultAccountEnabled: defaultAdminEnabled,
  defaultAccountPassword: defaultAdminPassword,
});

export const config = {
  chatSyncCursorEpoch: process.env.CHAT_SYNC_CURSOR_EPOCH || "initial",
  agentWorkspace: createAgentWorkspaceConfig(),
  env: nodeEnv,
  isProduction,
  host: (process.env.HOST || "127.0.0.1").trim(),
  port: parseNumber(process.env.PORT, 4390),
  trustProxyHops: parseTrustProxyHops(process.env.TRUST_PROXY_HOPS),
  corsOrigin: parseCorsOrigin(process.env.CORS_ORIGIN),
  adminEmails,
  createFirstUserAsAdmin,
  defaultAdmin: {
    enabled: defaultAdminEnabled,
    resetPasswordOnBootstrap: parseBoolean(
      process.env.DEFAULT_ADMIN_RESET_PASSWORD_ON_BOOTSTRAP,
      false,
    ),
    loginName: process.env.DEFAULT_ADMIN_LOGIN || "admin",
    email: process.env.DEFAULT_ADMIN_EMAIL || "admin@miaoxun.local",
    password: defaultAdminPassword,
    displayName: process.env.DEFAULT_ADMIN_DISPLAY_NAME || "妙讯管理员",
  },
  auth: {
    sessionTtlDays: parseNumber(process.env.SESSION_TTL_DAYS, 30),
  },
  newApi: createAgentModelConfig(process.env),
  chatMessageAI: {
    translationEnabled: parseStrictBoolean({ env: process.env, name: "CHAT_MESSAGE_TRANSLATION_ENABLED" }),
    transcriptionEnabled: parseStrictBoolean({ env: process.env, name: "CHAT_MESSAGE_TRANSCRIPTION_ENABLED" }),
    transcriptionUrl: process.env.CHAT_MESSAGE_TRANSCRIPTION_URL?.trim() || "",
    transcriptionApiKey: process.env.CHAT_MESSAGE_TRANSCRIPTION_API_KEY || "",
    transcriptionModel: process.env.CHAT_MESSAGE_TRANSCRIPTION_MODEL?.trim() || "",
  },
  mediaGeneration: createMediaGenerationConfig(process.env),
  dashscope: {
    baseUrl: (process.env.DASHSCOPE_API_BASE_URL || "https://dashscope.aliyuncs.com")
      .trim()
      .replace(/\/+$/, ""),
    apiKey: process.env.DASHSCOPE_API_KEY || "",
    workspaceId: (process.env.DASHSCOPE_WORKSPACE_ID || "").trim(),
    wanBaseUrl: (
      process.env.DASHSCOPE_WANX_BASE_URL
      || (process.env.DASHSCOPE_WORKSPACE_ID
        ? `https://${process.env.DASHSCOPE_WORKSPACE_ID}.cn-beijing.maas.aliyuncs.com`
        : "")
    ).trim().replace(/\/+$/, ""),
    tripoModel: (process.env.DASHSCOPE_TRIPO_MODEL || "Tripo/Tripo-H3.1").trim(),
    wanMultiviewModel: (
      process.env.DASHSCOPE_WAN_MULTIVIEW_MODEL || "wan2.7-image-pro"
    ).trim(),
    timeoutMs: parseNumber(process.env.DASHSCOPE_TIMEOUT_MS, 60000),
  },
  avatar3d: {
    enabled: parseBoolean(process.env.AVATAR_3D_ENABLED, false),
    providerCallsEnabled: avatar3dProviderCallsEnabled,
    allowlist: listFromEnv(process.env.AVATAR_3D_ALLOWLIST),
    requireAllowlist: isProduction,
    dailyLimit: parseNumber(process.env.AVATAR_3D_DAILY_LIMIT, 3),
    retentionDays: parseNumber(process.env.AVATAR_3D_RETENTION_DAYS, 7),
    costVersion: avatar3dCostVersion,
    referenceGenerationEstimatedCostFen: parseNumber(
      process.env.AVATAR_3D_REFERENCE_COST_FEN,
      200,
    ),
    qualityCostsFen: {
      standard: parseNumber(process.env.AVATAR_3D_STANDARD_COST_FEN, 280),
      ultra: parseNumber(process.env.AVATAR_3D_ULTRA_COST_FEN, 420),
    },
    providerReady: Boolean(
      avatar3dProviderCallsEnabled
      && process.env.DASHSCOPE_API_KEY
      && process.env.DASHSCOPE_WORKSPACE_ID
      && process.env.OSS_BUCKET
      && process.env.OSS_ENDPOINT
      && process.env.OSS_ACCESS_KEY_ID
      && process.env.OSS_ACCESS_KEY_SECRET
    ),
  },
  chatAttachments: createChatAttachmentConfig(process.env),
  chatVoiceCalls: createVoiceCallConfig(process.env),
  mediaRetrieval: createMediaRetrievalConfig(process.env),
  geocoding: {
    provider: (process.env.GEOCODING_PROVIDER || "nominatim").trim().toLowerCase(),
    reverseUrl: (process.env.GEOCODING_REVERSE_URL || "").trim(),
    userAgent: (process.env.GEOCODING_USER_AGENT || "").trim(),
    email: (process.env.GEOCODING_EMAIL || "").trim(),
    acceptLanguage: (process.env.GEOCODING_ACCEPT_LANGUAGE || "zh-CN,zh;q=0.9,en;q=0.6").trim(),
    timeoutMs: parseNumber(process.env.GEOCODING_TIMEOUT_MS, 15000),
    amapKey: (process.env.AMAP_WEB_SERVICE_KEY || "").trim(),
    amapReverseUrl: (process.env.AMAP_REVERSE_URL || "https://restapi.amap.com/v3/geocode/regeo").trim(),
  },
  oss: {
    region: (process.env.OSS_REGION || "").trim(),
    bucket: (process.env.OSS_BUCKET || "").trim(),
    endpoint: (process.env.OSS_ENDPOINT || "").trim(),
    internalEndpoint: (process.env.OSS_INTERNAL_ENDPOINT || "").trim(),
    publicBaseUrl: (process.env.OSS_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, ""),
    accessKeyId: (process.env.OSS_ACCESS_KEY_ID || "").trim(),
    accessKeySecret: process.env.OSS_ACCESS_KEY_SECRET || "",
    timeoutMs: parseNumber(process.env.OSS_TIMEOUT_MS, 60000),
  },
  localMediaRoot: path.resolve(
    process.env.MIAOXUN_LOCAL_MEDIA_ROOT || path.join(__dirname, "../storage/station-media"),
  ),
  agentAvatarRoot: path.resolve(
    process.env.MIAOXUN_AGENT_AVATAR_ROOT || path.join(__dirname, "../storage/agent-avatars"),
  ),
  agentImagePublicationEnabled: process.env.AGENT_IMAGE_PUBLICATION_ENABLED === "true",
  db: {
    configured: hasPostgresConfig,
    databaseUrl,
    host: process.env.POSTGRES_HOST || "127.0.0.1",
    port: parseNumber(process.env.POSTGRES_PORT, 5432),
    user: process.env.POSTGRES_USER || "postgres",
    password: process.env.POSTGRES_PASSWORD || "",
    database: process.env.POSTGRES_DATABASE || "marvels_chat",
    connectionLimit: parseNumber(process.env.POSTGRES_CONNECTION_LIMIT, 10),
  },
};

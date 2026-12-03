import crypto from "crypto";
import { config } from "./config.js";
import { query, withTransaction } from "./db.js";
import {
  computeAgentReleaseContractHash,
  isCompleteAgentIdentity,
} from "../../shared/agent-catalog.js";
import { getAgent } from "../../agents/registry.js";
import { activeSessionFilter, createPlainToken, hashToken, sessionExpiryDate } from "./auth.js";
import { HttpError } from "./http-error.js";
import { listWindowedMessagesForThreads } from "./chat-message-history.js";
import { agentScopesMatchDeclaration } from "./ai-agent-access.js";
import { aiIdPattern, createLegacyAiId, insertUserWithAiId } from "./ai-id.js";
import { createAvatarConfig } from "./avatar-service.js";
import { buildAgentReadiness } from "./agent-readiness-service.js";
import {
  listNotificationsForUser,
  markNotificationRead,
  markNotificationsRead,
  unreadNotificationCount,
} from "./notification-service.js";
import {
  getProfileForUser,
  getProfileVisibility,
  getStationContentForUser,
} from "./station-repository.js";
import { listSearchHistory } from "./search-repository.js";
import {
  displayInitial,
  mapAgentRun,
  normalizeDisplayName,
  normalizeEmail,
  normalizeLoginName,
  normalizeOnlineUserIds,
  normalizePhoneNumber,
  normalizePresenceMode,
  parseJson,
  publicUser,
  toIso,
} from "./repository-mappers.js";
import {
  listMessagesForThreads,
  listThreadsForUser,
} from "./message-repository.js";
import { listRelationshipProfiles } from "./social-repository.js";
import { listAgentUserMetrics } from "./agent-user-metrics.js";

export {
  listNotificationsForUser,
  markNotificationRead,
  markNotificationsRead,
  unreadNotificationCount,
  publicUser,
};

async function countUsers() {
  const rows = await query("SELECT COUNT(*) AS total FROM users");
  return Number(rows[0]?.total || 0);
}

export async function findUserByEmail(email) {
  const rows = await query("SELECT * FROM users WHERE email = ? LIMIT 1", [
    normalizeEmail(email),
  ]);
  return rows[0] || null;
}

export async function findUserByPhoneNumber(phoneNumber) {
  const rows = await query(
    "SELECT * FROM users WHERE phone_number = ? LIMIT 1",
    [normalizePhoneNumber(phoneNumber)],
  );
  return rows[0] || null;
}

async function findUserByLoginName(loginName) {
  const rows = await query("SELECT * FROM users WHERE login_name = ? LIMIT 1", [
    normalizeLoginName(loginName),
  ]);
  return rows[0] || null;
}

export async function findUserByLoginIdentifier(identifier) {
  const normalized = normalizeLoginName(identifier);
  if (!normalized) return null;
  return (await findUserByEmail(normalized))
    ?? (/^[0-9\s()+.-]+$/.test(normalized) && /[0-9]/.test(normalized)
      ? await findUserByPhoneNumber(normalized)
      : null)
    ?? (await findUserByLoginName(normalized))
    ?? await findUserByDisplayName(normalized);
}

export async function findUserByDisplayName(displayName, runQuery = query) {
  const rows = await runQuery(
    "SELECT * FROM users WHERE lower(display_name) = ? LIMIT 1",
    [normalizeDisplayName(displayName)],
  );
  return rows[0] || null;
}

export async function getUserById(userId) {
  const rows = await query("SELECT * FROM users WHERE id = ? LIMIT 1", [
    userId,
  ]);
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function getRawUserById(userId) {
  const rows = await query("SELECT * FROM users WHERE id = ? LIMIT 1", [
    userId,
  ]);
  return rows[0] || null;
}

export async function createUserWithDefaults(
  { email, phoneNumber = null, displayName, passwordHash, role, status = "active", id = null },
  { transaction = withTransaction, readUser = getUserById, returnId = false } = {},
) {
  const normalizedPhoneNumber = phoneNumber
    ? normalizePhoneNumber(phoneNumber)
    : null;
  const normalizedEmail = normalizeEmail(
    email ||
      (normalizedPhoneNumber
        ? `${normalizedPhoneNumber}@phone.miaoxun.local`
        : ""),
  );
  const userId = id || crypto.randomUUID();
  const nickname = displayName.trim();
  const avatarText = displayInitial(nickname);

  await transaction(async (connection) => {
    const legacyAiId = await createLegacyAiId(connection);
    const aiId = await insertUserWithAiId(async (candidate) => {
      const [rows] = await connection.execute(
        `INSERT INTO users
          (id, email, phone_number, password_hash, display_name, ai_id, ai_id_random, role, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (ai_id_random) DO NOTHING
        RETURNING id`,
        [
          userId,
          normalizedEmail,
          normalizedPhoneNumber,
          passwordHash,
          nickname,
          legacyAiId,
          candidate,
          role,
          status,
        ],
      );
      return rows.length > 0;
    });

    const avatarConfig = createAvatarConfig(aiId);

    await connection.execute(
      `INSERT INTO user_profiles
        (user_id, nickname, avatar_text, avatar_config, bio, community, activity_area, miao_points)
      VALUES (?, ?, ?, ?::jsonb, '', '', '', 0)`,
      [userId, nickname, avatarText, JSON.stringify(avatarConfig)],
    );

    await connection.execute(
      "INSERT INTO profile_visibility (user_id) VALUES (?)",
      [userId],
    );

    await ensureDefaultButlerAccess({ userId, connection });
  });

  return returnId ? { id: userId } : readUser(userId);
}

export async function createManagedUserWithAudit({
  email,
  displayName,
  passwordHash,
  role = "user",
  status = "active",
  actorUserId,
  payload = {},
  ipHash = null,
  userAgent = "",
  recordAudit = createUsageEvent,
}, { transaction = withTransaction, readUser = getUserById } = {}) {
  const userId = crypto.randomUUID();
  await transaction(async (connection) => {
    await createUserWithDefaults({
      id: userId,
      email,
      displayName,
      passwordHash,
      role,
      status,
    }, {
      transaction: async work => work(connection),
      readUser: async () => null,
      returnId: true,
    });
    await recordAudit({
      userId: actorUserId,
      eventType: "admin.user.create",
      targetType: "user",
      targetId: userId,
      payload,
      ipHash,
      userAgent,
    }, connection.query.bind(connection));
  });
  return readUser(userId);
}

export async function createSessionForUser(userId, { verifiedPasswordHash, audience = "app" } = {}) {
  const token = createPlainToken();
  const sessionId = crypto.randomUUID();
  const expiresAt = sessionExpiryDate(audience);

  await withTransaction(async ({ query: runQuery }) => {
    const [user] = await runQuery(
      "SELECT status, password_hash, role, admin_permissions FROM users WHERE id = ? FOR UPDATE", [userId],
    );
    if (user?.status !== "active" || (verifiedPasswordHash !== undefined && user.password_hash !== verifiedPasswordHash)) {
      throw new HttpError(401, "Account credentials changed. Sign in again.", { code: "LOGIN_CREDENTIALS_CHANGED" });
    }
    if (audience === "admin" && (user.role !== "admin" || !Array.isArray(user.admin_permissions) || !user.admin_permissions.length)) {
      throw new HttpError(403, "此账号没有后台访问权限。");
    }
    await runQuery(
      `INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, audience)
      VALUES (?, ?, ?, ?, ?)`,
      [sessionId, userId, hashToken(token), expiresAt, audience],
    );
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function markLogin(userId) {
  await query(
    "UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?",
    [userId],
  );
}

export async function revokeSession(sessionId, queryFn = query) {
  if (!sessionId) return;
  await queryFn(
    "UPDATE auth_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE id = ? AND revoked_at IS NULL",
    [sessionId],
  );
}

export async function revokeSessionsForUser(userId, queryFn = query) {
  await queryFn(
    `UPDATE auth_sessions
    SET revoked_at = CURRENT_TIMESTAMP
    WHERE user_id = ? AND revoked_at IS NULL`,
    [userId],
  );
}

export async function adminSessionSummary(userId) {
  const rows = await query(
    `SELECT
      COUNT(*) AS total,
      COUNT(*) FILTER (WHERE ${activeSessionFilter}) AS active,
      COUNT(*) FILTER (WHERE s.revoked_at IS NOT NULL) AS revoked
    FROM auth_sessions s
    WHERE user_id = ?`,
    [userId],
  );

  return {
    total: Number(rows[0]?.total || 0),
    active: Number(rows[0]?.active || 0),
    revoked: Number(rows[0]?.revoked || 0),
  };
}

export function parseAiIdFromScanPayload(payload) {
  const value = String(payload || "").trim();
  const match = value.match(/^miaoxun:\/\/ai\/([A-Za-z0-9]{12})(?:[?&][^#\s]+)?$/);
  return match ? match[1] : aiIdPattern.test(value) ? value : "";
}

async function listOwnedAgents(userId, registeredAgents = []) {
  const rows = await query(
    `SELECT user_id, agent_id, alias, enabled, granted_scopes, created_at
    FROM user_agents
    WHERE user_id = ?
      AND enabled = TRUE
    ORDER BY created_at ASC`,
    [userId],
  );
  const registry = new Map(registeredAgents.map((agent) => [agent.key, agent]));
  const metrics = await listAgentUserMetrics(userId, rows.map((row) => row.agent_id));

  return rows.map((row) => {
    const agent = registry.get(row.agent_id);
    return {
      id: row.agent_id,
      name: row.alias || agent?.identity?.displayName || null,
      description: agent?.description ?? null,
      category: agent?.category ?? null,
      enabled: Boolean(row.enabled),
      grantedScopes: parseJson(row.granted_scopes, []),
      published: agent?.published === true,
      identity: agent?.identity || null,
      createdAt: toIso(row.created_at),
      metrics: metrics.get(row.agent_id),
      collaborationCount: metrics.get(row.agent_id).completedInteractions,
    };
  });
}

export async function listAgentAccessForUser(
  userId,
  registeredAgents = [],
  queryFn = query,
) {
  const rows = await queryFn(
    `SELECT user_id, agent_id, alias, enabled, granted_scopes, created_at, updated_at
    FROM user_agents
    WHERE user_id = ?
    ORDER BY created_at ASC`,
    [userId],
  );
  const access = new Map(rows.map((row) => [row.agent_id, row]));

  return registeredAgents.map((agent) => {
    const row = access.get(agent.key);
    return {
      id: agent.key,
      name: row?.alias || agent.name,
      description: agent.description || "",
      category: agent.category || "",
      enabled: Boolean(row?.enabled),
      grantedScopes: parseJson(row?.granted_scopes, []),
      createdAt: toIso(row?.created_at),
      updatedAt: toIso(row?.updated_at),
    };
  });
}

function transactionQuery(connection) {
  if (typeof connection?.query === "function") return connection.query;
  if (typeof connection?.execute === "function") {
    return async (sql, params = []) => {
      const [rows] = await connection.execute(sql, params);
      return rows || [];
    };
  }
  throw new Error("Agent access requires a transaction connection.");
}

async function ensureAgentThread(
  connection,
  { userId, agent, alias, welcomeSource = "admin_agent_enable" },
) {
  const queryFn = transactionQuery(connection);
  const existingThreads = await queryFn(
    "SELECT id FROM chat_threads WHERE user_id = ? AND agent_id = ? LIMIT 1",
    [userId, agent.key],
  );
  if (existingThreads.length) {
    await queryFn(
      `UPDATE chat_threads
      SET status_text = '在线 · Agent', kind = 'agent'
      WHERE user_id = ? AND agent_id = ?
        AND (status_text IS DISTINCT FROM '在线 · Agent' OR kind IS DISTINCT FROM 'agent')`,
      [userId, agent.key],
    );
    return;
  }

  const threadId = crypto.randomUUID();
  const messageId = crypto.randomUUID();
  const resolvedAlias = alias || agent.name || agent.key;
  await connection.execute(
    `INSERT INTO chat_threads
        (id, user_id, title, status_text, avatar_text, agent_id, kind, pinned)
      VALUES (?, ?, ?, '在线 · Agent', ?, ?, 'agent', FALSE)`,
    [threadId, userId, resolvedAlias, displayInitial(resolvedAlias), agent.key],
  );
  await connection.execute(
    `INSERT INTO chat_messages
        (id, thread_id, user_id, sender_type, sender_name, content, metadata)
      VALUES (?, ?, ?, 'agent', ?, ?, ?)`,
    [
      messageId,
      threadId,
      userId,
      resolvedAlias,
      `${resolvedAlias} 已添加，可以开始对话。`,
      JSON.stringify({ source: welcomeSource, agentId: agent.key }),
    ],
  );
}

/**
 * Keep the built-in Butler enabled with its complete declared grant. This is
 * the account default, so reconcile stale access rows while preserving the
 * owner's alias; other Agents remain governed by explicit owner grants.
 */
export async function ensureDefaultButlerAccess({ userId, connection = null }) {
  if (!connection) {
    return withTransaction((transaction) =>
      ensureDefaultButlerAccess({ userId, connection: transaction }),
    );
  }

  const queryFn = transactionQuery(connection);
  const registeredAgent = await getAgent("miaoxun-butler");
  if (!registeredAgent)
    throw new Error("The default Butler Agent is not registered.");
  // New accounts must use one complete, current, operator-published identity.
  // The registry supplies executable permissions and version; presentation is
  // read from the release-backed catalog projection only.
  const catalogueRows = await queryFn(
    `SELECT display_name, description, identity_mark, identity_shape,
            identity_colors, identity_avatar, status, release_version, contract_hash,
            source, updated_at
       FROM agent_catalog
      WHERE agent_id = ?
      LIMIT 1`,
    [registeredAgent.key],
  );
  const catalogue = catalogueRows?.[0];
  const catalogueIdentity = catalogue
    ? {
        key: registeredAgent.key,
        avatarKind: catalogue.identity_avatar ? "agent-image" : "agent-mark",
        ...(catalogue.identity_avatar
          ? { avatar: parseJson(catalogue.identity_avatar, null) }
          : {}),
        displayName: catalogue.display_name,
        description: catalogue.description,
        mark: catalogue.identity_mark,
        shape: catalogue.identity_shape,
        colors: parseJson(catalogue.identity_colors, {}),
        published: catalogue.status === "published",
        source: catalogue.source,
        updatedAt: toIso(catalogue.updated_at),
      }
    : null;
  const expectedContractHash =
    catalogueIdentity && isCompleteAgentIdentity(catalogueIdentity)
      ? computeAgentReleaseContractHash({
          key: registeredAgent.key,
          version: registeredAgent.version,
          permissions: registeredAgent.permissions,
          identity: catalogueIdentity,
        })
      : null;
  if (
    !catalogue ||
    !isCompleteAgentIdentity(catalogueIdentity) ||
    catalogue.status !== "published" ||
    catalogue.release_version !== registeredAgent.version ||
    catalogue.contract_hash !== expectedContractHash
  ) {
    throw new HttpError(409, "默认妙讯管家尚未完成发布身份合同", {
      code: "AGENT_IDENTITY_CONTRACT_INCOMPLETE",
    });
  }
  const agent = {
    ...registeredAgent,
    name: catalogueIdentity.displayName,
    description: catalogueIdentity.description,
    published: true,
    identity: catalogueIdentity,
  };
  const grantedScopes = resolveAgentGrantedScopes(agent, agent.permissions);
  const users = await queryFn("SELECT id FROM users WHERE id = ? FOR UPDATE", [
    userId,
  ]);
  if (!users[0]) throw new HttpError(404, "User not found");

  const existing = await queryFn(
    `SELECT enabled, granted_scopes, alias
    FROM user_agents
    WHERE user_id = ? AND agent_id = ?
    FOR UPDATE`,
    [userId, agent.key],
  );
  if (existing.length) {
    const hasDefaultGrant =
      Boolean(existing[0].enabled) &&
      agentScopesMatchDeclaration(
        agent,
        parseJson(existing[0].granted_scopes, []),
      );
    if (hasDefaultGrant) {
      await ensureAgentThread(connection, {
        userId,
        agent,
        alias: existing[0].alias,
        welcomeSource: "account_default",
      });
      return { added: false, enabled: true, grantedScopes };
    }

    await queryFn(
      `UPDATE user_agents
      SET enabled = TRUE, granted_scopes = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND agent_id = ?`,
      [JSON.stringify(grantedScopes), userId, agent.key],
    );
    await ensureAgentThread(connection, {
      userId,
      agent,
      alias: existing[0].alias,
      welcomeSource: "account_default",
    });
  } else {
    await setUserAgentAccess({
      userId,
      agent,
      enabled: true,
      grantedScopes,
      connection,
      welcomeSource: "account_default",
    });
  }
  await createUsageEvent(
    {
      userId,
      eventType: "agent.access.default_granted",
      targetType: "agent",
      targetId: agent.key,
      payload: { grantedScopes, source: "account_default" },
    },
    queryFn,
  );
  return { added: !existing.length, enabled: true, grantedScopes };
}

export async function setUserAgentAccess({
  userId,
  agent,
  enabled,
  alias = "",
  aliasSource = null,
  grantedScopes,
  connection = null,
  welcomeSource = "admin_agent_enable",
}) {
  const resolvedScopes = enabled
    ? resolveAgentGrantedScopes(agent, grantedScopes)
    : [];
  if (!connection) {
    return withTransaction((transaction) =>
      setUserAgentAccess({
        userId,
        agent,
        enabled,
        alias,
        aliasSource,
        grantedScopes,
        connection: transaction,
        welcomeSource,
      }),
    );
  }
  const queryFn = transactionQuery(connection);
  // Serialize concurrent enable/disable requests and thread creation per owner.
  const users = await queryFn("SELECT id FROM users WHERE id = ? FOR UPDATE", [
    userId,
  ]);
  if (!users[0]) throw new HttpError(404, "User not found");
  const requestedAlias = String(alias || "").trim();
  const resolvedAlias =
    aliasSource === "system"
      ? agent.name || agent.key
      : requestedAlias || agent.name || agent.key;
  const resolvedAliasSource =
    aliasSource === "system" || aliasSource === "custom"
      ? aliasSource
      : requestedAlias
        ? "custom"
        : "system";
  const accessRows = await queryFn(
    `INSERT INTO user_agents
      (user_id, agent_id, alias, enabled, granted_scopes, alias_source)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, agent_id) DO UPDATE SET
      alias = CASE
        WHEN EXCLUDED.alias_source = 'custom' THEN EXCLUDED.alias
        WHEN user_agents.alias IS NOT NULL AND user_agents.alias <> '' THEN user_agents.alias
        ELSE EXCLUDED.alias
      END,
      alias_source = CASE
        WHEN EXCLUDED.alias_source = 'custom' THEN 'custom'
        WHEN user_agents.alias_source = 'custom' THEN 'custom'
        WHEN user_agents.alias IS NOT NULL AND user_agents.alias <> '' THEN user_agents.alias_source
        ELSE EXCLUDED.alias_source
      END,
      enabled = EXCLUDED.enabled,
      granted_scopes = EXCLUDED.granted_scopes,
      updated_at = CURRENT_TIMESTAMP
    RETURNING alias`,
    [
      userId,
      agent.key,
      resolvedAlias,
      enabled,
      JSON.stringify(resolvedScopes),
      resolvedAliasSource,
    ],
  );
  const effectiveAlias = accessRows[0]?.alias || resolvedAlias;

  if (enabled) {
    await ensureAgentThread(connection, {
      userId,
      agent,
      alias: effectiveAlias,
      welcomeSource,
    });
  } else {
    await queryFn(
      "UPDATE chat_threads SET status_text = '已停用' WHERE user_id = ? AND agent_id = ?",
      [userId, agent.key],
    );
  }

  return listAgentAccessForUser(userId, [agent], queryFn);
}

export function resolveAgentGrantedScopes(agent, requestedScopes) {
  const declaredScopes = Array.isArray(agent?.permissions)
    ? agent.permissions
    : [];
  if (
    !Array.isArray(requestedScopes) ||
    requestedScopes.some((scope) => typeof scope !== "string" || !scope)
  ) {
    throw new HttpError(
      400,
      "Agent access requires explicitly confirmed scopes.",
    );
  }
  const scopes = requestedScopes;
  const unknownScopes = scopes.filter(
    (scope) => !declaredScopes.includes(scope),
  );
  if (unknownScopes.length) {
    throw new HttpError(
      400,
      `Unsupported Agent scopes: ${unknownScopes.join(", ")}`,
    );
  }
  if (!agentScopesMatchDeclaration(agent, scopes)) {
    throw new HttpError(
      400,
      "添加 Agent 需要确认全部声明权限，请在“我”重新确认 Agent 权限。",
      { code: "AGENT_FULL_ACCESS_REQUIRED" },
    );
  }
  return Array.from(new Set(scopes));
}

export async function createUsageEvent(
  {
    userId,
    eventType,
    targetType = null,
    targetId = null,
    payload = {},
    ipHash = null,
    userAgent = "",
  },
  queryFn = query,
) {
  const id = crypto.randomUUID();
  await queryFn(
    `INSERT INTO usage_events
      (id, user_id, event_type, target_type, target_id, payload, ip_hash, user_agent)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      eventType,
      targetType,
      targetId,
      JSON.stringify(payload),
      ipHash,
      userAgent,
    ],
  );
  return { id };
}

export async function createAgentRun(run, queryFn = query) {
  const id = crypto.randomUUID();
  await queryFn(
    `INSERT INTO agent_runs
      (
        id, user_id, agent_id, thread_id, input_message_id, output_message_id,
        status, provider, latency_ms, token_prompt, token_completion, token_total,
        cost_cents, error_message, finished_at
      )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
    [
      id,
      run.userId,
      run.agentId,
      run.threadId,
      run.inputMessageId,
      run.outputMessageId || null,
      run.status,
      run.provider || "unknown",
      run.latencyMs ?? null,
      run.tokenPrompt ?? null,
      run.tokenCompletion ?? null,
      run.tokenTotal ?? null,
      run.costCents ?? null,
      run.errorMessage || null,
    ],
  );

  const rows = await queryFn("SELECT * FROM agent_runs WHERE id = ? LIMIT 1", [
    id,
  ]);
  return rows[0] ? mapAgentRun(rows[0]) : { id };
}

export async function getBootstrapForUser(
  user,
  registeredAgents,
  onlineUserIds = [],
  ownedRegistryAgents = registeredAgents,
  windowed = false,
) {
  const serverTime = new Date().toISOString();
  const onlineIds = normalizeOnlineUserIds(onlineUserIds);
  const [
    context,
    messagesByThread,
    notifications,
    unreadNotices,
    profileVisibility,
    searchHistory,
    following,
    followers,
    friends,
    agentReadiness,
  ] = await Promise.all([
    getAgentContextForUser(user, registeredAgents, ownedRegistryAgents),
    windowed
      ? listWindowedMessagesForThreads(user.id).then((result) => result.messagesByThread)
      : listMessagesForThreads(user.id),
    listNotificationsForUser(user.id),
    unreadNotificationCount(user.id),
    getProfileVisibility(user.id),
    listSearchHistory(user.id),
    listRelationshipProfiles(user.id, "following", 60, onlineIds),
    listRelationshipProfiles(user.id, "followers", 60, onlineIds),
    listRelationshipProfiles(user.id, "friends", 60, onlineIds),
    buildAgentReadiness(),
  ]);
  // Read generations after messages so a concurrent clear can suppress any
  // previous history before the bootstrap response is assembled.
  const threads = await listThreadsForUser(user.id, onlineIds);

  return {
    source: "postgresql",
    serverTime,
    user,
    profile: context.profile,
    threads,
    messagesByThread,
    notices: notifications,
    unreadNoticeCount: unreadNotices,
    profileVisibility,
    searchHistory,
    relationships: {
      following,
      followers,
      friends,
    },
    stationContent: context.stationContent,
    modules: context.modules,
    agentReadiness,
    agents: {
      registered: registeredAgents,
      owned: context.ownedAgents,
    },
  };
}

export async function updateUserPresenceMode(userId, presenceMode) {
  const normalized = normalizePresenceMode(presenceMode);
  const rows = await query(
    `UPDATE users
    SET presence_mode = ?
    WHERE id = ?
    RETURNING *`,
    [normalized, userId],
  );
  if (!rows.length) {
    throw new HttpError(404, "User not found");
  }
  return publicUser(rows[0]);
}

export async function getAgentContextForUser(
  user,
  registeredAgents = [],
  ownedRegistryAgents = registeredAgents,
) {
  const [profile, ownedAgents, stationContent] = await Promise.all([
    getProfileForUser(user.id),
    listOwnedAgents(user.id, ownedRegistryAgents),
    getStationContentForUser(user.id),
  ]);

  return {
    user,
    profile,
    ownedAgents,
    registeredAgents,
    stationContent,
    modules: buildAppModules({ profile, ownedAgents, registeredAgents }),
  };
}

export function buildAppModules({
  profile,
  ownedAgents = [],
  registeredAgents = [],
}) {
  const agentRegistered = (key) =>
    registeredAgents.some((agent) => agent.key === key);
  const connected = (key, title, description, meta = {}) => ({
    key,
    title,
    status: "connected",
    label: "已接入",
    description,
    ...meta,
  });
  const pending = (key, title, description, needs = []) => ({
    key,
    title,
    status: "pending",
    label: "待接入",
    description,
    needs,
  });

  return {
    profile: connected(
      "profile",
      "小站资料",
      "昵称、简介、社区和活动区域来自 user_profiles。",
      {
        counts: {
          miaoPoints: Number(profile?.miaoPoints || 0),
          following: Number(profile?.followingCount || 0),
          followers: Number(profile?.followersCount || 0),
          likes: Number(profile?.likesCount || 0),
          collections: Number(profile?.collectionsCount || 0),
        },
      },
    ),
    messages: connected(
      "messages",
      "妙讯会话",
      "会话与消息来自 chat_threads / chat_messages。",
    ),
    notices: connected(
      "notices",
      "通知",
      "通知来自 notifications 表中的社交与系统通知。",
    ),
    agents: connected("agents", "AI伙伴", "已授权 Agent 来自 user_agents。", {
      enabledCount: ownedAgents.length,
      registeredCount: registeredAgents.length,
    }),
    aiQr: connected(
      "ai-qr",
      "AI ID 动态码",
      "由真实 AI ID 在前端生成短效动态码。",
    ),
    search: connected(
      "search",
      "搜索",
      "搜索记录来自 search_history；好友、会话和 Agent 使用真实同步数据检索。",
    ),
    points: connected(
      "points",
      "妙点明细",
      "余额来自 user_profiles，明细来自 miao_point_ledger。",
    ),
    privacy: connected(
      "privacy",
      "主页可见范围",
      "主页字段和内容可见范围由 profile_visibility 与内容 visibility 校验。",
    ),
    notifications: pending(
      "notifications",
      "通知偏好",
      "通知由真实事件聚合，偏好配置表尚未接入。",
      ["notification_preferences"],
    ),
    createGroup: pending(
      "createGroup",
      "创建群",
      "保留创建群入口，尚未接入群组与成员表。",
      ["groups", "group_members"],
    ),
    addFriend: connected(
      "addFriend",
      "添加好友",
      "好友申请写入 social_requests，通知写入 notifications。",
    ),
    scan: connected(
      "scan",
      "扫码",
      "扫码结果经后端解析 AI ID 后打开公开主页。",
    ),
    stationAvatar: connected(
      "station-avatar",
      "3D个人形象",
      "App 通过独立的3D形象流程读取 avatar_3d_models，不绑定 Agent 会话。",
    ),
    posts: connected(
      "posts",
      "我的动态",
      "动态来自 station_posts，媒体关联来自 station_post_media。",
    ),
    diary: agentRegistered("comic-diary")
      ? connected(
          "diary",
          "个人日记",
          "漫画日记 Agent 已注册；手写日记来自 station_diary_entries，分镜草稿保存到 station_comic_diaries。",
          {
            needs: ["image_generation", "comic_rendering"],
          },
        )
      : connected(
          "diary",
          "个人日记",
          "手写日记来自 station_diary_entries；Agent 生成和漫画分镜仍需单独接入。",
          {
            needs: ["generation_jobs", "diary_frames"],
          },
        ),
    video: agentRegistered("video-production")
      ? connected(
          "video",
          "视频脚本",
          "视频制作 Agent 可通过协作任务编写文字脚本和镜头建议，成果在妙页任务中查看；尚不支持视频成片。",
          {
            needs: [
              "video_generation_provider",
              "render_queue",
              "asset_storage",
            ],
          },
        )
      : pending(
          "video",
          "视频脚本",
          "视频脚本 Agent 尚未注册；当前不支持视频成片。",
          ["video_production_agent"],
        ),
    album: agentRegistered("album-manager")
      ? connected(
          "album",
          "个人相册",
          "支持用户标签和文字查找；相册 Agent 通过已授权的视觉索引检索真实素材。",
          {
            needs: ["storage_provider", "vision_captioning", "media_audits"],
          },
        )
      : connected(
          "album",
          "个人相册",
          "相册元数据来自 station_albums，媒体资产来自 station_media_assets。",
          {
            needs: ["storage_provider", "upload_credentials", "media_audits"],
          },
        ),
    music: pending(
      "music",
      "音乐菜单",
      "保留音乐菜单入口，尚未接入音乐偏好与外部授权。",
      ["music_items", "external_music_auth"],
    ),
    social: connected(
      "social",
      "社交网络",
      "关注、粉丝、好友关系和关系列表来自 social_relationships。",
      { needs: ["trust_scores", "interaction_events"] },
    ),
    outfits: connected(
      "outfits",
      "今日穿搭",
      "穿搭记录来自 station_outfits，当前保存 avatar_config 快照；正式衣物素材库仍需接入。",
      {
        needs: ["wardrobe_assets", "asset_audits"],
      },
    ),
    files: agentRegistered("file-preprocessor")
      ? connected(
          "files",
          "我的文件",
          "登记文字预览和文件信息；需要模型摘要时在对话中提供文字，设备文件上传与解析尚未开放。",
          {
            needs: ["storage_provider", "memory_items", "document_parsers"],
          },
        )
      : pending(
          "files",
          "我的文件",
          "保留文件入口，尚未接入云存储、记忆和资产归档。",
          ["file_assets", "memory_items", "storage_provider"],
        ),
    siteAgent: agentRegistered("site-builder")
      ? connected("site-agent", "建站 Agent", "site-builder Agent 已注册。")
      : pending(
          "site-agent",
          "建站 Agent",
          "保留自然语言建站入口，尚未注册 site-builder Agent。",
          [
            "agents/site-builder.agent.js",
            "station_templates",
            "generation_jobs",
          ],
        ),
    publish: connected(
      "publish",
      "发布动态",
      "发布内容写入 station_posts，图片和视频通过 station_media_assets 关联。",
      { needs: ["content_moderation", "post_audits"] },
    ),
  };
}

export async function determineUserRole(email) {
  if (config.adminEmails.includes(normalizeEmail(email))) return "admin";
  if (!config.createFirstUserAsAdmin) return "user";

  const total = await countUsers();
  return total === 0 ? "admin" : "user";
}

export const hashRequestIp = (ip) =>
  ip
    ? crypto.createHash("sha256").update(String(ip)).digest("hex").slice(0, 32)
    : null;

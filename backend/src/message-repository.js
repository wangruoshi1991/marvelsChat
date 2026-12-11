import crypto from "crypto";
import { query, withTransaction } from "./db.js";
import { HttpError } from "./http-error.js";
import { assertNoBlockBetween, blockedChatReplySql, visibleChatMessageSql, visibleChatThreadSql } from "./social-block-access.js";
import { activeGroupMemberMute } from "./group-member-mute.js";
import { historyCreatedAtColumn, historyTimestampSql, listWindowedMessagesForThreads, ordinaryHistoryThreadSql } from "./chat-message-history.js";
import {
  displayInitial,
  mapAgentRun,
  mapMessage,
  mapThread,
  normalizeOnlineUserIds,
  recallWindowMs,
  sqlLimit,
} from "./repository-mappers.js";

// A workspace contribution belongs to the existing Agent conversation, but is
// not a model chat turn. Project only fixed lifecycle text here: goals, result
// bodies and summaries must keep their workspace read-authorization boundary.
// Historical rounds keep their own node time; a new round cannot redate an old
// participant's contribution or manufacture a fresh unread message.
const workspaceThreadActivityJoin = `LEFT JOIN LATERAL (
  SELECT latest.node_id, latest.updated_at,
    CASE
      WHEN latest.is_current_round AND latest.workspace_status = 'waiting_input' THEN
        CASE WHEN waiting.decision->>'type' = 'request_access' THEN
          CASE WHEN EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(waiting.decision->'requirements', '[]'::jsonb)) requirement
            WHERE requirement->>'reason' = 'authorization_required'
          ) THEN '协作任务等待授权' ELSE '协作任务需要重新发起' END
        ELSE '协作任务等待补充信息' END
      WHEN latest.is_current_round AND latest.workspace_status = 'awaiting_plan_confirmation'
        THEN '协作任务等待确认规划'
      WHEN latest.is_current_round AND latest.workspace_status = 'awaiting_confirmation'
        THEN '协作任务等待确认'
      WHEN latest.is_current_round AND latest.workspace_status = 'cancelling'
        THEN '协作任务正在取消'
      WHEN latest.capability = 'workspace.coordinate' AND latest.is_current_round THEN
        CASE latest.workspace_status
          WHEN 'queued' THEN '协作任务等待执行'
          WHEN 'running' THEN '协作任务正在处理'
          WHEN 'succeeded' THEN '协作任务已完成'
          WHEN 'failed' THEN '协作任务失败'
          WHEN 'interrupted' THEN '协作任务已中断'
          WHEN 'cancelled' THEN '协作任务已取消'
        END
      ELSE CASE latest.node_status
        WHEN 'queued' THEN '协作贡献等待执行'
        WHEN 'running' THEN '协作贡献正在处理'
        WHEN 'succeeded' THEN '协作贡献已完成'
        WHEN 'failed' THEN '协作贡献失败'
        WHEN 'interrupted' THEN '协作贡献已中断'
        WHEN 'cancelled' THEN '协作贡献已取消'
      END
    END AS preview
  FROM (
    SELECT node.id AS node_id, node.workspace_id, node.user_id,
      node.capability, node.status AS node_status,
      workspace.current_round, workspace.status AS workspace_status,
      node.round_number = workspace.current_round AS is_current_round,
      CASE WHEN node.round_number = workspace.current_round
        THEN GREATEST(node.updated_at, workspace.updated_at) ELSE node.updated_at END AS updated_at
    FROM agent_workspace_nodes node
    JOIN agent_workspaces workspace ON workspace.id = node.workspace_id AND workspace.user_id = node.user_id
    WHERE t.kind = 'agent' AND t.peer_user_id IS NULL
      AND node.user_id = t.user_id AND node.agent_id = t.agent_id
      AND workspace.input->'albumChatDelivery' IS DISTINCT FROM 'true'::jsonb
    ORDER BY updated_at DESC, node.updated_at DESC, node.id DESC LIMIT 1
  ) latest
  LEFT JOIN LATERAL (
    SELECT coordinator.result->'decision' AS decision
    FROM agent_workspace_nodes coordinator
    WHERE latest.is_current_round AND latest.workspace_status = 'waiting_input'
      AND coordinator.workspace_id = latest.workspace_id AND coordinator.user_id = latest.user_id
      AND coordinator.round_number = latest.current_round
      AND coordinator.capability = 'workspace.coordinate' AND coordinator.status = 'succeeded'
    ORDER BY coordinator.created_at DESC, coordinator.id DESC LIMIT 1
  ) waiting ON TRUE
) workspace_activity ON TRUE`;

const lastThreadMessageJoin = `LEFT JOIN chat_messages last_message ON last_message.id = (
  SELECT message.id FROM chat_messages message
  WHERE message.thread_id = t.id AND message.deleted_at IS NULL
    AND ${visibleChatMessageSql("message")}
  ORDER BY message.created_at DESC, message.id DESC LIMIT 1
)`;

const threadActivityColumns = `GREATEST(t.updated_at, workspace_activity.updated_at) AS updated_at,
  CASE WHEN workspace_activity.updated_at > last_message.created_at OR last_message.id IS NULL
    THEN workspace_activity.preview
    WHEN last_message.metadata->'workspaceContext'->>'nodeId' IS NOT NULL THEN
      CASE WHEN last_message.sender_type = 'agent' THEN '协作讨论已回复' ELSE '正在讨论协作成果' END
    ELSE last_message.content END AS last_content,
  GREATEST(last_message.created_at, workspace_activity.updated_at) AS last_message_at`;

const threadSyncTime = "GREATEST(t.updated_at, workspace_activity.updated_at, t.management_updated_at)";
const threadGroupMembershipJoin = `LEFT JOIN chat_group_members group_membership
  ON group_membership.group_id = t.group_id AND group_membership.user_id = t.user_id
  LEFT JOIN chat_groups thread_group ON thread_group.id = t.group_id`;
const threadGroupMembershipColumn = `CASE
  WHEN group_membership.user_id IS NULL THEN NULL
  WHEN group_membership.left_at IS NULL THEN 'active'
  ELSE group_membership.departure_reason
END AS group_membership_status,
CASE WHEN group_membership.left_at IS NULL AND group_membership.user_id IS NOT NULL THEN
  CASE WHEN thread_group.owner_user_id = t.user_id THEN 'owner' ELSE group_membership.role END
END AS group_role,
${activeGroupMemberMute("group_membership.muted_until")} AS group_muted_until,
CASE WHEN group_membership.left_at IS NULL AND group_membership.user_id IS NOT NULL
  THEN thread_group.announcement_version END AS group_announcement_version,
CASE WHEN group_membership.left_at IS NULL AND group_membership.user_id IS NOT NULL
  THEN thread_group.announcement <> '' AND thread_group.announcement_version > group_membership.announcement_read_version
END AS group_announcement_unread`;
const manageableThread = `agent_id IS NULL AND (
  (kind = 'direct' AND peer_user_id IS NOT NULL) OR
  (kind = 'group' AND group_id IS NOT NULL)
)`;
const unreadGroupMention = `mention.thread_id = t.id AND mention.user_id = t.user_id
        AND mention.history_revision = t.history_revision
        AND mention.unread_sequence IS NOT NULL
        AND mention.unread_sequence > t.unread_delivered - t.unread_count
        AND mention.deleted_at IS NULL AND mention.recalled_at IS NULL
        AND ${visibleChatMessageSql("mention")}
        AND mention.metadata @> '{"mentionedCurrentUser":true}'::jsonb`;
const groupMentionProjection = `CASE WHEN t.kind = 'group' AND t.group_id IS NOT NULL THEN
    CASE WHEN t.hidden_at IS NOT NULL OR t.unread_count = 0 THEN 0 ELSE (
      SELECT count(*) FROM chat_messages mention WHERE ${unreadGroupMention}
    ) END
  END AS unread_mention_count,
  CASE WHEN t.kind = 'group' AND t.group_id IS NOT NULL
    THEN ${historyTimestampSql("COALESCE(t.management_updated_at, t.updated_at)")} END AS unread_mentions_updated_at`;
const groupBlockedUnreadProjection = `CASE WHEN t.kind = 'group' THEN
  CASE WHEN t.unread_count = 0 THEN 0 ELSE (
    SELECT count(*) FROM chat_messages unread
    WHERE unread.thread_id = t.id AND unread.user_id = t.user_id
      AND unread.history_revision = t.history_revision
      AND unread.unread_sequence > t.unread_delivered - t.unread_count
      AND NOT (${visibleChatMessageSql("unread")})
  ) END END AS blocked_unread_count`;
const threadStateColumns = `t.unread_delivered, t.unread_count, t.pinned, t.muted, t.manual_unread, t.hidden_at,
  t.history_revision, t.preferences_revision, ${groupMentionProjection}, ${groupBlockedUnreadProjection}`;

async function getUserProfileSummary(connection, userId) {
  const [rows] = await connection.execute(
    `SELECT
      u.id,
      u.display_name,
      p.nickname,
      p.avatar_text
    FROM users u
    JOIN user_profiles p ON p.user_id = u.id
    WHERE u.id = ? AND u.status = 'active'
    LIMIT 1`,
    [userId],
  );
  return rows[0] || null;
}

export async function ensureDirectFriendThread(connection, ownerUserId, peerUserId) {
  const peer = await getUserProfileSummary(connection, peerUserId);
  if (!peer) {
    throw new HttpError(404, "Friend user not found");
  }

  const [existingRows] = await connection.execute(
    "SELECT * FROM chat_threads WHERE user_id = ? AND peer_user_id = ? LIMIT 1",
    [ownerUserId, peerUserId],
  );
  if (existingRows.length) {
    const existing = existingRows[0];
    const nextTitle = peer.nickname || peer.display_name;
    const nextAvatarText = peer.avatar_text || displayInitial(nextTitle);
    if (existing.title !== nextTitle || existing.avatar_text !== nextAvatarText) {
      await connection.execute(
        `UPDATE chat_threads
        SET title = ?, avatar_text = ?, status_text = '好友'
        WHERE id = ?`,
        [nextTitle, nextAvatarText, existing.id],
      );
    }
    return existing.id;
  }

  const threadId = crypto.randomUUID();
  await connection.execute(
    `INSERT INTO chat_threads
      (id, user_id, title, status_text, avatar_text, agent_id, peer_user_id, kind)
    VALUES (?, ?, ?, '好友', ?, NULL, ?, 'direct')
    ON CONFLICT (user_id, peer_user_id)
    WHERE peer_user_id IS NOT NULL
    DO UPDATE SET
      title = EXCLUDED.title,
      status_text = EXCLUDED.status_text,
      avatar_text = EXCLUDED.avatar_text,
      updated_at = chat_threads.updated_at
    RETURNING id`,
    [threadId, ownerUserId, peer.nickname || peer.display_name, peer.avatar_text || displayInitial(peer.display_name), peerUserId],
  );

  const [rows] = await connection.execute(
    "SELECT id FROM chat_threads WHERE user_id = ? AND peer_user_id = ? LIMIT 1",
    [ownerUserId, peerUserId],
  );
  return rows[0]?.id || threadId;
}

async function assertActiveFriendship(connection, userId, friendUserId) {
  if (userId === friendUserId) {
    throw new HttpError(400, "Cannot open a friend thread with yourself");
  }
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS total
    FROM social_relationships
    WHERE relation_type = 'friend'
      AND status = 'active'
      AND (
        (follower_user_id = ? AND followed_user_id = ?)
        OR (follower_user_id = ? AND followed_user_id = ?)
      )`,
    [userId, friendUserId, friendUserId, userId],
  );
  if (Number(rows[0]?.total || 0) !== 2) {
    throw new HttpError(403, "Friend relationship is required");
  }
}

export async function ensureFriendThreadPair(connection, userId, friendUserId) {
  const ownerThreadId = await ensureDirectFriendThread(connection, userId, friendUserId);
  await ensureDirectFriendThread(connection, friendUserId, userId);
  return ownerThreadId;
}

async function ensureAuthorizedFriendThread(userId, friendUserId) {
  return withTransaction(async (connection) => {
    await lockDirectConversation(connection, userId, friendUserId);
    await assertNoBlockBetween(connection.query, userId, friendUserId);
    await assertActiveFriendship(connection, userId, friendUserId);
    return ensureFriendThreadPair(connection, userId, friendUserId);
  });
}

export async function ensureFriendThreadForUser(userId, friendUserId, onlineUserIds = [], windowed = false) {
  const threadId = await ensureAuthorizedFriendThread(userId, friendUserId);
  return getThreadWithMessagesForUser(userId, threadId, onlineUserIds, windowed);
}

export async function mirrorDirectMessageToPeer({ thread, senderUser, content, metadata = {}, clientMessageId }) {
  if (!thread.peerUserId) {
    return null;
  }

  const peerThreadId = await ensureAuthorizedFriendThread(thread.peerUserId, senderUser.id);
  return addMessageToThreadOnce({
    userId: thread.peerUserId,
    threadId: peerThreadId,
    senderType: "user",
    senderName: senderUser.displayName,
    content,
    metadata: { source: "direct", ...metadata, senderUserId: senderUser.id },
    clientMessageId,
    countUnread: true,
  });
}

export async function getMessageByClientId({ userId, threadId, clientMessageId, source }, runQuery = query) {
  const rows = await runQuery(
    `SELECT m.*, CASE WHEN ${ordinaryHistoryThreadSql}
      THEN ${historyTimestampSql("m.created_at")} END AS timeline_created_at
    FROM chat_messages m
    JOIN chat_threads t ON t.id = m.thread_id
    WHERE t.user_id = ? AND t.id = ? AND m.client_message_id = ?
      ${source ? "AND m.metadata ->> 'source' = ?" : ''}
    LIMIT 1`,
    [userId, threadId, clientMessageId, ...(source ? [source] : [])],
  );
  return rows[0] ? mapMessage(rows[0]) : null;
}

export async function addMessageToThreadOnce(options) {
  const lookup = {
    userId: options.userId,
    threadId: options.threadId,
    clientMessageId: options.clientMessageId,
    source: options.metadata?.source,
  };
  const existing = await getMessageByClientId(lookup);
  if (existing) return { message: existing, created: false };
  try {
    return await addMessageToThread(options);
  } catch (error) {
    if (error?.code !== '23505') throw error;
    const raced = await getMessageByClientId(lookup);
    if (!raced && ['uniq_messages_owner_client_message', 'uniq_messages_thread_client_message'].includes(error?.constraint)) {
      throw new HttpError(409, 'Client message ID already belongs to another message');
    }
    if (!raced) throw error;
    return { message: raced, created: false };
  }
}

export async function getAgentResultForInput(inputMessageId) {
  const rows = await query(
    `SELECT r.*,
      m.id AS output_id
    FROM agent_runs r
    LEFT JOIN chat_messages m ON m.id = r.output_message_id
    WHERE r.input_message_id = ?
    ORDER BY r.created_at DESC, r.id DESC LIMIT 1`,
    [inputMessageId],
  );
  if (!rows.length) return null;
  const row = rows[0];
  const output = row.output_id
    ? (await query('SELECT * FROM chat_messages WHERE id = ? LIMIT 1', [row.output_id]))[0]
    : null;
  return {
    agentRun: mapAgentRun(row),
    outputMessage: output ? mapMessage(output) : null,
  };
}

export async function completeAgentMessageOnce({
  userId,
  threadId,
  inputMessageId,
  agentId,
  senderName,
  content,
  metadata,
  status,
  provider,
  latencyMs,
  tokenUsage = null,
  errorMessage = null,
  prepareCompletion = null,
  connection: transactionConnection = null,
}) {
  const complete = async (connection) => {
    const [inputs] = await connection.execute(
      `SELECT id FROM chat_messages
       WHERE id = ? AND thread_id = ? AND user_id = ? AND sender_type = 'user'
         AND deleted_at IS NULL AND recalled_at IS NULL
       FOR UPDATE`,
      [inputMessageId, threadId, userId],
    );
    if (!inputs.length) throw new HttpError(404, "Input message not found");
    const [existingRuns] = await connection.execute(
      "SELECT * FROM agent_runs WHERE input_message_id = ? AND run_type = 'chat' LIMIT 1",
      [inputMessageId],
    );
    if (existingRuns.length) {
      const run = existingRuns[0];
      const [outputs] = await connection.execute(
        "SELECT * FROM chat_messages WHERE id = ? LIMIT 1",
        [run.output_message_id],
      );
      if (!outputs.length) throw new HttpError(503, "Agent response is incomplete");
      return {
        agentRun: mapAgentRun(run),
        outputMessage: mapMessage(outputs[0]),
        created: false,
      };
    }

    // Run side effects only after locking the original input and checking for
    // a completion. A stale-message repair may already have won this race.
    // The callback and reply commit share this transaction or roll back together.
    if (prepareCompletion) {
      const prepared = await prepareCompletion(connection);
      content = prepared?.content ?? content;
      metadata = { ...metadata, ...prepared?.metadata };
    }
    const outputId = crypto.randomUUID();
    const runId = crypto.randomUUID();
    const [outputs] = await connection.execute(
      `INSERT INTO chat_messages
         (id, thread_id, user_id, sender_type, sender_name, content, metadata)
       VALUES (?, ?, ?, 'agent', ?, ?, ?::jsonb)
       RETURNING *`,
      [outputId, threadId, userId, senderName, content, JSON.stringify(metadata)],
    );
    const [runs] = await connection.execute(
      `INSERT INTO agent_runs
         (id, user_id, agent_id, thread_id, input_message_id, output_message_id,
          status, provider, latency_ms, token_prompt, token_completion, token_total,
          error_message, lifecycle_status, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
       RETURNING *`,
      [
        runId, userId, agentId, threadId, inputMessageId, outputId,
        status, provider, latencyMs,
        tokenUsage?.prompt ?? null, tokenUsage?.completion ?? null,
        tokenUsage?.total ?? null, errorMessage,
        status === "success" ? "succeeded" : "failed",
      ],
    );
    await connection.execute(
      "UPDATE chat_threads SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [threadId],
    );
    return {
      agentRun: mapAgentRun(runs[0]),
      outputMessage: mapMessage(outputs[0]),
      created: true,
    };
  };
  return transactionConnection ? complete(transactionConnection) : withTransaction(complete);
}

// A received UI suggestion may consume provider resources even if its source
// was recalled while the request was running. Keep only the known receipt;
// a withdrawn input must never receive a reply or a confirmable preview.
export async function recordDiscardedUIAgentMessageReceipt({
  userId, threadId, inputMessageId, receipt, latencyMs,
}) {
  if (!receipt?.provider) return false;
  return withTransaction(async connection => {
    const inputs = await connection.query(`SELECT id FROM chat_messages
      WHERE id = ? AND thread_id = ? AND user_id = ? AND sender_type = 'user'
        AND (deleted_at IS NOT NULL OR recalled_at IS NOT NULL) FOR UPDATE`,
    [inputMessageId, threadId, userId]);
    if (!inputs.length) return false;
    const rows = await connection.query(`INSERT INTO agent_runs
      (id,user_id,agent_id,thread_id,input_message_id,status,provider,latency_ms,
        token_prompt,token_completion,token_total,error_message,lifecycle_status,finished_at)
      VALUES (?,?,'ui-agent',?,?,'error',?,?,?,?,?,'AI_CONTEXT_CHANGED','failed',CURRENT_TIMESTAMP)
      ON CONFLICT (input_message_id) WHERE input_message_id IS NOT NULL AND run_type = 'chat'
      DO NOTHING RETURNING id`,
    [crypto.randomUUID(), userId, threadId, inputMessageId, receipt.provider, latencyMs,
      receipt.tokenUsage?.prompt ?? null, receipt.tokenUsage?.completion ?? null, receipt.tokenUsage?.total ?? null]);
    return rows.length > 0;
  });
}

export async function listThreadsForUser(userId, onlineUserIds = [], threadIds = null) {
  if (threadIds?.length === 0) return [];
  const onlineIds = normalizeOnlineUserIds(onlineUserIds);
  const rows = await query(
    `SELECT
      t.*,
      peer_user.ai_id AS peer_ai_id,
      peer_user.ai_id_random AS peer_ai_id_random,
      peer_user.presence_mode AS peer_presence_mode,
      (peer_user.id = ANY(?::text[])) AS peer_is_connected,
      peer_profile.avatar_config AS peer_avatar_config,
      ${threadGroupMembershipColumn},
      ${groupMentionProjection},
      ${groupBlockedUnreadProjection},
      ${threadActivityColumns}
    FROM chat_threads t
    LEFT JOIN users peer_user
      ON peer_user.id = t.peer_user_id
    LEFT JOIN user_profiles peer_profile
      ON peer_profile.user_id = t.peer_user_id
    ${threadGroupMembershipJoin}
    ${lastThreadMessageJoin}
    ${workspaceThreadActivityJoin}
    WHERE t.user_id = ? AND ${visibleChatThreadSql("t")}
      ${threadIds ? "AND t.id = ANY(?::bpchar[])" : ""}
    ORDER BY t.pinned DESC,
      COALESCE(GREATEST(last_message.created_at, workspace_activity.updated_at), t.updated_at) DESC, t.id DESC`,
    [onlineIds, userId, ...(threadIds ? [threadIds] : [])],
  );

  return rows.map(mapThread);
}

export async function listThreadIdsUpdatedSince(userId, updatedAfter) {
  if (!updatedAfter) {
    const rows = await query(
      `SELECT t.id FROM chat_threads t
      ${workspaceThreadActivityJoin}
      WHERE t.user_id = ?
      ORDER BY ${threadSyncTime} ASC, t.id ASC`,
      [userId],
    );
    return rows.map((row) => row.id);
  }

  const rows = await query(
    `SELECT t.id FROM chat_threads t
    ${workspaceThreadActivityJoin}
    WHERE t.user_id = ? AND (GREATEST(t.updated_at, workspace_activity.updated_at) >= ? OR
      t.management_updated_at >= (?::timestamptz - INTERVAL '5 seconds'))
    ORDER BY ${threadSyncTime} ASC, t.id ASC`,
    [userId, updatedAfter, updatedAfter],
  );
  return rows.map((row) => row.id);
}

export async function listMessagesForThreads(userId, threadIds = null) {
  if (threadIds?.length === 0) return {};

  const rows = await query(
    `SELECT m.*, ${blockedChatReplySql("m")}
    FROM chat_messages m
    JOIN chat_threads t ON t.id = m.thread_id
    WHERE t.user_id = ? AND m.deleted_at IS NULL
      AND ${visibleChatThreadSql("t")} AND ${visibleChatMessageSql("m")}
      ${threadIds ? "AND m.thread_id = ANY(?::bpchar[])" : ""}
    ORDER BY m.created_at ASC, m.id ASC`,
    threadIds ? [userId, threadIds] : [userId],
  );

  return rows.reduce((groups, row) => {
    const message = mapMessage(row);
    groups[message.threadId] ||= [];
    groups[message.threadId].push(message);
    return groups;
  }, {});
}

export function messagesInThreadHistory(thread, messages) {
  const revision = thread.historyRevision ?? 0;
  return messages.filter((message) => (message.historyRevision ?? 0) === revision);
}

export async function getThreadWithMessagesForUser(userId, threadId, onlineUserIds = [], windowed = false) {
  const messagesByThread = windowed
    ? (await listWindowedMessagesForThreads(userId, [threadId])).messagesByThread
    : await listMessagesForThreads(userId, [threadId]);
  const thread = await getThreadForUser(userId, threadId, onlineUserIds);
  if (!thread) throw new HttpError(404, "Thread not found");
  const messages = messagesInThreadHistory(thread, messagesByThread[threadId] || []);
  return { thread, messages };
}

export async function listDeletedMessageIdsForUserSince(userId, deletedAfter) {
  if (!deletedAfter) return {};

  // Replay a short overlap across read/commit ordering. IDs are idempotent,
  // and the query uses the existing (thread_id, deleted_at, created_at) index.
  const rows = await query(
    `SELECT m.id, m.thread_id
    FROM chat_messages m
    JOIN chat_threads t ON t.id = m.thread_id
    WHERE t.user_id = ? AND t.kind IN ('direct', 'group') AND t.agent_id IS NULL
      AND m.history_revision = t.history_revision
      AND m.deleted_at >= (?::timestamptz - INTERVAL '5 seconds')`,
    [userId, deletedAfter],
  );
  return rows.reduce((groups, row) => {
    groups[row.thread_id] ||= [];
    groups[row.thread_id].push(row.id);
    return groups;
  }, {});
}

export async function listRecentMessagesForThread(userId, threadId, limit = 12) {
  const rows = await query(
    `SELECT *
    FROM (
      SELECT m.*
      FROM chat_messages m
      JOIN chat_threads t ON t.id = m.thread_id
      WHERE t.user_id = ? AND m.thread_id = ? AND m.deleted_at IS NULL
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ?
    ) recent
    ORDER BY recent.created_at ASC, recent.id ASC`,
    [userId, threadId, sqlLimit(limit, 12, 30)],
  );

  return rows.map(mapMessage);
}

// Resolve the input's ordering boundary inside PostgreSQL. Mapping its timestamp
// to a JS Date loses microseconds, and text equality cannot identify a turn.
// Selected-contribution discussions have separately authorized model context;
// neither those turns nor the earlier ordinary chain may bleed across that
// explicit boundary, even after a linked message is recalled or soft deleted.
export async function listAgentHistoryBeforeInput(userId, threadId, inputMessageId, limit = 12) {
  const rows = await query(
    `SELECT m.* FROM chat_messages m
     JOIN chat_threads t ON t.id = m.thread_id
     JOIN chat_messages input ON input.id = ? AND input.user_id = m.user_id AND input.thread_id = m.thread_id
     LEFT JOIN LATERAL (
       SELECT boundary.created_at, boundary.id FROM chat_messages boundary
       WHERE boundary.thread_id = input.thread_id AND boundary.user_id = input.user_id
         AND boundary.metadata->'workspaceContext'->>'nodeId' IS NOT NULL
         AND (boundary.created_at, boundary.id) < (input.created_at, input.id)
       ORDER BY boundary.created_at DESC, boundary.id DESC LIMIT 1
     ) contribution_boundary ON TRUE
     WHERE t.user_id = ? AND m.user_id = ? AND m.thread_id = ?
       AND input.sender_type = 'user' AND input.deleted_at IS NULL AND input.recalled_at IS NULL
       AND input.metadata->'workspaceContext'->>'nodeId' IS NULL
       AND (m.created_at, m.id) < (input.created_at, input.id)
       AND m.deleted_at IS NULL AND m.recalled_at IS NULL
       AND m.metadata->'workspaceContext'->>'nodeId' IS NULL
       AND (contribution_boundary.id IS NULL OR (m.created_at, m.id) > (contribution_boundary.created_at, contribution_boundary.id))
     ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
    [inputMessageId, userId, userId, threadId, sqlLimit(limit, 12, 30)],
  );
  return rows.reverse().map(mapMessage);
}

export async function listMessagesForThreadSince(userId, threadId, createdAfter = null) {
  const rows = createdAfter
    ? await query(
        `SELECT m.*, ${blockedChatReplySql("m")}
        FROM chat_messages m
        JOIN chat_threads t ON t.id = m.thread_id
        WHERE t.user_id = ? AND m.thread_id = ? AND m.created_at >= ? AND m.deleted_at IS NULL
          AND ${visibleChatThreadSql("t")} AND ${visibleChatMessageSql("m")}
        ORDER BY m.created_at ASC, m.id ASC`,
        [userId, threadId, createdAfter],
      )
    : await query(
        `SELECT m.*, ${blockedChatReplySql("m")}
        FROM chat_messages m
        JOIN chat_threads t ON t.id = m.thread_id
        WHERE t.user_id = ? AND m.thread_id = ? AND m.deleted_at IS NULL
          AND ${visibleChatThreadSql("t")} AND ${visibleChatMessageSql("m")}
        ORDER BY m.created_at ASC, m.id ASC`,
        [userId, threadId],
      );

  return rows.map(mapMessage);
}

export async function getThreadForUser(userId, threadId, onlineUserIds = []) {
  const onlineIds = normalizeOnlineUserIds(onlineUserIds);
  const rows = await query(
    `SELECT
      t.*,
      peer_user.ai_id AS peer_ai_id,
      peer_user.ai_id_random AS peer_ai_id_random,
      peer_user.presence_mode AS peer_presence_mode,
      (peer_user.id = ANY(?::text[])) AS peer_is_connected,
      peer_profile.avatar_config AS peer_avatar_config,
      ${threadGroupMembershipColumn},
      ${groupMentionProjection},
      ${groupBlockedUnreadProjection},
      ${threadActivityColumns}
    FROM chat_threads t
    LEFT JOIN users peer_user
      ON peer_user.id = t.peer_user_id
    LEFT JOIN user_profiles peer_profile
      ON peer_profile.user_id = t.peer_user_id
    ${threadGroupMembershipJoin}
    ${lastThreadMessageJoin}
    ${workspaceThreadActivityJoin}
    WHERE t.user_id = ? AND t.id = ? AND ${visibleChatThreadSql("t")}
    LIMIT 1`,
    [onlineIds, userId, threadId],
  );
  return rows[0] ? mapThread(rows[0]) : null;
}

export async function getMessageForUser({ userId, threadId, messageId }) {
  const rows = await query(
    `SELECT m.*, ${blockedChatReplySql("m")}
    FROM chat_messages m
    JOIN chat_threads t ON t.id = m.thread_id
    WHERE t.user_id = ? AND t.id = ? AND m.id = ? AND m.deleted_at IS NULL
      AND ${visibleChatThreadSql("t")} AND ${visibleChatMessageSql("m")}
    LIMIT 1`,
    [userId, threadId, messageId],
  );
  return rows[0] ? mapMessage(rows[0]) : null;
}

export function directConversationLockKey(userId, peerUserId) {
  return `direct:${[userId, peerUserId].sort().join(":")}`;
}

export async function lockDirectConversation(connection, userId, peerUserId) {
  if (!peerUserId) return;
  // Both sides acquire the same conversation lock before any message row.
  // Reply insertion and recall cannot publish stale snapshots or lock each
  // other's local copies in opposite order.
  await connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?::text, 0))", [directConversationLockKey(userId, peerUserId)]);
}

async function lockThreadConversation(connection, userId, thread) {
  if (thread.group_id) {
    await connection.query("SELECT id FROM chat_groups WHERE id = ? FOR UPDATE", [thread.group_id]);
  } else {
    await lockDirectConversation(connection, userId, thread.peer_user_id);
  }
}

async function updateThreadForMessage(connection, threadId, countUnread, canRevive, ordinary) {
  const increment = Number(countUnread);
  const [row] = await connection.query(
    `WITH prior AS (
      SELECT id, hidden_at IS NOT NULL AND ?::boolean AS revived
      FROM chat_threads WHERE id = ? FOR NO KEY UPDATE
    )
    UPDATE chat_threads t SET
      updated_at = clock_timestamp(),
      unread_count = t.unread_count + ?,
      unread_delivered = t.unread_delivered + ?,
      hidden_at = CASE WHEN prior.revived THEN NULL ELSE t.hidden_at END,
      preferences_revision = t.preferences_revision + prior.revived::integer,
      management_updated_at = CASE WHEN ?::boolean THEN clock_timestamp() ELSE t.management_updated_at END
    FROM prior WHERE t.id = prior.id RETURNING t.*, prior.revived`,
    [canRevive, threadId, increment, increment, ordinary],
  );
  if (!row) throw new HttpError(404, "Thread not found");
  return row;
}

export async function insertHumanMessageCopy(connection, {
  userId, threadId, senderName, content, metadata, clientMessageId, countUnread,
  groupReceiptRecipientCount = null,
}) {
  const delivery = await updateThreadForMessage(connection, threadId, countUnread, true, true);
  const [row] = await connection.query(`INSERT INTO chat_messages
    (id, thread_id, user_id, sender_type, sender_name, content, metadata, client_message_id,
      unread_sequence, history_revision, thread_preferences_revision, group_receipt_recipient_count, created_at)
    VALUES (?, ?, ?, 'user', ?, ?, ?::jsonb, ?, ?, ?, ?, ?, clock_timestamp())
    RETURNING *, ${historyCreatedAtColumn}`,
  [crypto.randomUUID(), threadId, userId, senderName, content, JSON.stringify(metadata),
    clientMessageId, countUnread ? delivery.unread_delivered : null, delivery.history_revision, delivery.preferences_revision,
    groupReceiptRecipientCount]);
  return {
    ...mapMessage(row),
    ...(delivery.revived ? { threadManagementState: await threadState(connection.query, userId, threadId) } : {}),
  };
}

async function addMessageToThread({
  userId,
  threadId,
  senderType,
  senderName,
  content,
  metadata = {},
  clientMessageId = crypto.randomUUID(),
  countUnread,
  admitNewMessage,
}) {
  const messageId = crypto.randomUUID();
  const shouldIncreaseUnread = countUnread ?? senderType !== "user";

  return withTransaction(async (connection) => {
    const [threads] = await connection.execute(
      "SELECT id, peer_user_id FROM chat_threads WHERE user_id = ? AND id = ? LIMIT 1",
      [userId, threadId],
    );
    if (!threads.length) throw new HttpError(404, "Thread not found");
    await lockDirectConversation(connection, userId, threads[0].peer_user_id);
    if (threads[0].peer_user_id)
      await assertNoBlockBetween(connection.query, userId, threads[0].peer_user_id);
    if (admitNewMessage) {
      const existing = await getMessageByClientId(
        { userId, threadId, clientMessageId, source: metadata.source },
        connection.query,
      );
      if (existing) return { message: existing, created: false };
      if (threads[0].peer_user_id)
        await assertActiveFriendship(connection, userId, threads[0].peer_user_id);
      admitNewMessage();
    }
    let resolvedMetadata =
      threads[0].peer_user_id && senderType === "user"
        ? { ...metadata, senderUserId: metadata.senderUserId || userId }
        : metadata;
    let deliveredContent = content;
    let recalledAt = null;
    if (threads[0].peer_user_id && metadata.source === "direct") {
      // The sender copy can be recalled on another device before this separate
      // delivery transaction begins. Never resurrect its request-body text.
      const [original] = await connection.query(`SELECT m.content, m.recalled_at FROM chat_messages m
        JOIN chat_threads t ON t.id = m.thread_id
        WHERE t.user_id = ? AND t.peer_user_id = ? AND t.kind = 'direct'
          AND m.client_message_id = ? AND m.metadata ->> 'source' = 'app'
          AND m.metadata ->> 'senderUserId' = ?`,
      [metadata.senderUserId, userId, clientMessageId, metadata.senderUserId]);
      if (!original) throw new HttpError(404, "Original message not found");
      deliveredContent = original.recalled_at ? "" : original.content;
      recalledAt = original.recalled_at;
    }

    if (metadata.replyTo?.messageId) {
      const [target] = await connection.query(`SELECT m.* FROM chat_messages m
        JOIN chat_threads t ON t.id = m.thread_id
        WHERE m.id = ? AND m.deleted_at IS NULL AND
          (m.thread_id = ? OR (?::boolean AND t.user_id = ? AND t.peer_user_id = ? AND t.kind = 'direct'))
        FOR SHARE OF m`, [metadata.replyTo.messageId, threadId,
        metadata.source === "direct", metadata.senderUserId || userId, userId]);
      if (!target) throw new HttpError(404, "Reply target not found");
      let localTargetId = target.id;
      if (target.thread_id !== threadId) {
        const [local] = await connection.query(`SELECT id FROM chat_messages
          WHERE thread_id = ? AND client_message_id = ? AND metadata ->> 'senderUserId' = ?`,
        [threadId, target.client_message_id, target.metadata?.senderUserId]);
        if (!local) throw new HttpError(404, "Reply target not found");
        localTargetId = local.id;
      }
      resolvedMetadata = { ...resolvedMetadata, replyTo: {
        messageId: localTargetId, senderName: target.sender_name,
        content: target.recalled_at ? "" : target.content,
        recalledAt: target.recalled_at ? new Date(target.recalled_at).toISOString() : null,
      } };
    }

    const ordinary = Boolean(threads[0].peer_user_id);
    const delivery = await updateThreadForMessage(
      connection, threadId, shouldIncreaseUnread, senderType === 'user' && !recalledAt, ordinary,
    );
    const [row] = await connection.query(
      `INSERT INTO chat_messages
        (id, thread_id, user_id, sender_type, sender_name, content, metadata, client_message_id, recalled_at,
          unread_sequence, history_revision, thread_preferences_revision, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${ordinary ? "clock_timestamp()" : "CURRENT_TIMESTAMP"})
      RETURNING *${ordinary ? `, ${historyCreatedAtColumn}` : ""}`,
      [messageId, threadId, userId, senderType, senderName, deliveredContent, JSON.stringify(resolvedMetadata), clientMessageId, recalledAt,
        shouldIncreaseUnread ? delivery.unread_delivered : null, delivery.history_revision, delivery.preferences_revision],
    );
    return {
      message: {
        ...mapMessage(row),
        ...(delivery.revived ? { threadManagementState: mapThreadState(delivery) } : {}),
      },
      created: true,
    };
  });
}

export function deleteMessageForUser({ userId, threadId, messageId }) {
  return withTransaction(async connection => {
    const [thread] = await connection.query(
      "SELECT group_id FROM chat_threads WHERE user_id = ? AND id = ?", [userId, threadId]);
    if (!thread) throw new HttpError(404, "Message not found");
    if (thread.group_id) await lockThreadConversation(connection, userId, thread);
    const [removed] = await connection.query(
      `UPDATE chat_messages m
      SET deleted_at = clock_timestamp()
      FROM chat_threads t
      WHERE t.user_id = ? AND t.id = ? AND m.thread_id = t.id
        AND m.id = ? AND m.deleted_at IS NULL
      RETURNING m.id, m.thread_id, t.kind, t.agent_id,
        m.metadata @> '{"mentionedCurrentUser":true}'::jsonb AS was_mention`,
      [userId, threadId, messageId],
    );
    if (!removed) {
      const [existing] = await connection.query(
        `SELECT m.id FROM chat_messages m
         JOIN chat_threads t ON t.id = m.thread_id
         WHERE t.user_id = ? AND t.id = ? AND m.id = ? AND m.deleted_at IS NOT NULL`,
        [userId, threadId, messageId],
      );
      if (existing) return { already_deleted: true };
      throw new HttpError(404, "Message not found");
    }
    if (thread.group_id && removed.was_mention) await markMentionVisibilityChanged(connection, threadId);
    return removed;
  });
}

function markMentionVisibilityChanged(connection, threadId) {
  return connection.query(
    "UPDATE chat_threads SET management_updated_at = clock_timestamp() WHERE id = ?", [threadId]);
}

export async function deleteMessagesForUser({ userId, threadId, messageIds }) {
  return withTransaction(async (connection) => {
    const [thread] = await connection.query(
      `SELECT group_id, peer_user_id FROM chat_threads
      WHERE id = ? AND user_id = ? AND kind IN ('direct', 'group') AND agent_id IS NULL`,
      [threadId, userId],
    );
    if (!thread) throw new HttpError(404, "Thread not found");

    // Use the same lock order as delivery, forwarding and recall.
    await lockThreadConversation(connection, userId, thread);

    const rows = await connection.query(
      `SELECT id, deleted_at, metadata @> '{"mentionedCurrentUser":true}'::jsonb AS was_mention FROM chat_messages
      WHERE thread_id = ? AND id = ANY(?::bpchar[])
      ORDER BY id FOR NO KEY UPDATE`,
      [threadId, messageIds],
    );
    const pendingIds = rows.filter((row) => !row.deleted_at).map((row) => row.id);
    if (pendingIds.length) {
      await connection.query(
        `UPDATE chat_messages SET deleted_at = clock_timestamp()
        WHERE thread_id = ? AND id = ANY(?::bpchar[]) AND deleted_at IS NULL`,
        [threadId, pendingIds],
      );
    }
    if (thread.group_id && rows.some(row => !row.deleted_at && row.was_mention))
      await markMentionVisibilityChanged(connection, threadId);
    const statusById = new Map(rows.map(row => [row.id, row]));
    return messageIds.map(messageId => {
      const row = statusById.get(messageId);
      return {
        messageId,
        status: row ? row.deleted_at ? "already_deleted" : "deleted" : "unavailable",
        ...(row?.was_mention && !row.deleted_at ? { wasMention: true } : {}),
      };
    });
  });
}

const groupModerationRecallWindowMs = 24 * 60 * 60 * 1000;
const groupModeratedRecallPermission = () => new HttpError(403, "你没有权限撤回这条群消息。", {
  code: "GROUP_MODERATED_RECALL_PERMISSION_REQUIRED",
});
const groupModeratedRecallUnsupported = () => new HttpError(400, "仅支持撤回本群成员发送的群聊消息。", {
  code: "GROUP_MODERATED_RECALL_UNSUPPORTED",
});

async function withdrawQuotedSnapshots(connection, recalledCopies, recalledAt, groupId) {
  const copyThreadIds = [...new Set(recalledCopies.map(copy => copy.thread_id))];
  const copyIds = recalledCopies.map(copy => copy.id);
  // Some group replies have no local target ID because the recipient joined
  // later or deleted their own history. A linked sibling identifies those
  // replies by group, request key and original reply author.
  return connection.query(`WITH quote_threads AS (
      SELECT id, group_id FROM chat_threads WHERE group_id = ? OR id = ANY(?::text[])
    ), group_replies AS (
      SELECT DISTINCT quote.client_message_id, quote.metadata ->> 'senderUserId' AS sender_user_id
      FROM chat_messages quote JOIN quote_threads thread ON thread.id = quote.thread_id
      WHERE thread.group_id IS NOT NULL AND quote.metadata -> 'replyTo' ->> 'messageId' = ANY(?::text[])
    )
    UPDATE chat_messages m
    SET metadata = jsonb_set(m.metadata, '{replyTo}', (m.metadata -> 'replyTo') ||
      jsonb_build_object('content', '', 'recalledAt', ?::text))
    FROM quote_threads t
    WHERE t.id = m.thread_id AND m.metadata -> 'replyTo' IS NOT NULL
      AND (m.metadata -> 'replyTo' ->> 'messageId' = ANY(?::text[])
        OR EXISTS (
          SELECT 1 FROM group_replies reply WHERE m.client_message_id = reply.client_message_id
            AND m.metadata ->> 'senderUserId' = reply.sender_user_id
            AND m.metadata -> 'replyTo' ->> 'unavailable' IS DISTINCT FROM 'true'
        ))
      AND (m.metadata -> 'replyTo' ->> 'content' IS DISTINCT FROM ''
        OR m.metadata -> 'replyTo' ->> 'recalledAt' IS DISTINCT FROM ?::text)
    RETURNING m.*, ${blockedChatReplySql("m")}, NOT (${visibleChatMessageSql("m")}) AS block_hidden`,
  [groupId, copyThreadIds, copyIds, recalledAt, copyIds, recalledAt]);
}

export async function recallMessageForUser({ userId, threadId, messageId, mode }) {
  return withTransaction(async (connection) => {
    const moderation = mode === "moderation";
    const [conversation] = await connection.query(
      "SELECT kind, agent_id, group_id, peer_user_id FROM chat_threads WHERE id = ? AND user_id = ?",
      [threadId, userId],
    );
    if (!conversation) throw new HttpError(404, "Message not found");
    if (moderation && (conversation.kind !== "group" || !conversation.group_id || conversation.agent_id))
      throw groupModeratedRecallUnsupported();
    // Group sends lock the group before reading reply targets. Recall must use
    // the same order, before taking any original or mirror message lock.
    let group;
    if (conversation.group_id)
      [group] = await connection.query("SELECT owner_user_id FROM chat_groups WHERE id = ? FOR UPDATE", [conversation.group_id]);
    if (moderation) {
      const [member] = await connection.query(`SELECT m.role FROM chat_group_members m JOIN users u ON u.id = m.user_id
        WHERE m.group_id = ? AND m.user_id = ? AND m.left_at IS NULL AND u.status = 'active'`, [conversation.group_id, userId]);
      if (!group || !member || (group.owner_user_id !== userId && member.role !== "admin"))
        throw groupModeratedRecallPermission();
    }
    await lockDirectConversation(connection, userId, conversation.peer_user_id);
    const [row] = await connection.query(
      `SELECT m.*, t.peer_user_id, t.group_id
       FROM chat_messages m
       JOIN chat_threads t ON t.id = m.thread_id
       WHERE t.user_id = ? AND m.user_id = ? AND t.id = ? AND m.id = ? AND m.deleted_at IS NULL
       FOR UPDATE OF m`,
      [userId, userId, threadId, messageId],
    );
    if (!row) throw new HttpError(404, "Message not found");

    const message = mapMessage(row);
    const senderUserId = message.metadata?.senderUserId;
    // Agent inputs use source=app without a direct-message sender marker. An
    // incoming mirror must never inherit authorship from its local owner.
    const authoredByUser = senderUserId === userId ||
      (message.metadata?.source === "app" && senderUserId == null);
    if (moderation) {
      if (authoredByUser) throw groupModeratedRecallPermission();
      if (message.senderType !== "user" || message.metadata?.source !== "group" ||
          message.metadata.groupId !== conversation.group_id || typeof senderUserId !== "string" || !senderUserId)
        throw groupModeratedRecallUnsupported();
      if (group.owner_user_id !== userId) {
        const [sender] = await connection.query(`SELECT role FROM chat_group_members
          WHERE group_id = ? AND user_id = ? AND left_at IS NULL`, [conversation.group_id, senderUserId]);
        if (senderUserId === group.owner_user_id || sender?.role === "admin") throw groupModeratedRecallPermission();
      }
    } else if (message.senderType !== "user" || !authoredByUser) {
      throw new HttpError(403, "Only the sender can recall this message");
    }
    if (!row.client_message_id) {
      if (moderation) throw new HttpError(409, "这条历史消息没有撤回记录标识。", { code: "GROUP_MODERATED_RECALL_UNTRACKED" });
      throw new HttpError(409, "This message was created before recall tracking was enabled");
    }

    const firstRecallWasModerated = row.recalled_at ? message.metadata.groupModeratedRecall === true : moderation;
    const recallMetadata = JSON.stringify({
      recalledByUserId: row.recalled_at ? message.metadata.recalledByUserId || userId : userId,
      ...(firstRecallWasModerated ? { groupModeratedRecall: true } : {}),
    });
    const [ownRow] = row.recalled_at ? [row] : await connection.query(
      `UPDATE chat_messages
       SET recalled_at = clock_timestamp(), content = '',
         metadata = (COALESCE(metadata, '{}'::jsonb) - 'mergedForward' - 'groupMentions' - 'mentionedCurrentUser') || ?::jsonb
       WHERE id = ? AND user_id = ? AND recalled_at IS NULL
         AND created_at >= clock_timestamp() - (? * INTERVAL '1 second')
       RETURNING *`,
      [recallMetadata, messageId, userId, (moderation ? groupModerationRecallWindowMs : recallWindowMs) / 1000],
    );
    if (!ownRow) {
      if (moderation) throw new HttpError(409, "消息发出超过 24 小时，不能撤回。", { code: "GROUP_MODERATED_RECALL_EXPIRED" });
      throw new HttpError(409, "消息发出超过 1 分钟，不能撤回");
    }

    let peerRow = null;
    let groupDeliveries = [];
    let groupPinChangedUserIds = [];
    const recalledCopies = [row];
    if (row.group_id) {
      const copies = await connection.query(`SELECT m.id, m.thread_id, m.user_id, m.recalled_at, m.deleted_at,
        m.metadata @> '{"mentionedCurrentUser":true}'::jsonb AS was_mention FROM chat_messages m
        JOIN chat_threads t ON t.id = m.thread_id AND t.user_id = m.user_id
        WHERE t.group_id = ? AND m.id <> ? AND m.client_message_id = ? AND m.sender_type = 'user'
          AND m.metadata ->> 'senderUserId' = ? AND (
            m.metadata ->> 'source' = 'group' OR (m.metadata ->> 'source' = 'app' AND m.user_id = ?)
          )`, [row.group_id, messageId, row.client_message_id, senderUserId, senderUserId]);
      const pendingIds = copies.filter(copy => !copy.recalled_at).map(copy => copy.id);
      const changedCopies = pendingIds.length ? await connection.query(`UPDATE chat_messages m
        SET recalled_at = ?::timestamptz, content = '',
          metadata = (COALESCE(m.metadata, '{}'::jsonb) - 'mergedForward' - 'groupMentions' - 'mentionedCurrentUser') || ?::jsonb
        WHERE m.id = ANY(?::bpchar[]) AND m.recalled_at IS NULL
        RETURNING m.*, NOT (${visibleChatMessageSql("m")}) AS block_hidden`,
      [ownRow.recalled_at, recallMetadata, pendingIds]) : [];
      groupDeliveries = changedCopies.filter(copy => !copy.deleted_at && !copy.block_hidden)
        .map(copy => ({ userId: copy.user_id, message: mapMessage(copy) }));
      recalledCopies.push(...copies);
      // The group lock serializes this invalidation with pin writes and expiry
      // replacement. Personal history deletion does not clear the shared pin.
      const affected = await connection.query(`WITH cleared AS (
        UPDATE chat_group_message_pins
        SET revision = revision + 1, sender_user_id = NULL, client_message_id = NULL,
          duration = NULL, pinned_at = NULL, expires_at = NULL
        WHERE group_id = ? AND sender_user_id = ? AND client_message_id = ?
        RETURNING group_id
      )
      SELECT m.user_id FROM cleared
      JOIN chat_group_members m ON m.group_id = cleared.group_id AND m.left_at IS NULL
      JOIN users u ON u.id = m.user_id AND u.status = 'active'`,
      [row.group_id, senderUserId, row.client_message_id]);
      groupPinChangedUserIds = affected.map(({ user_id }) => user_id);
    }
    if (row.peer_user_id) {
      // Match the reciprocal conversation and original author, not a global
      // client ID. Other users may legitimately choose the same client ID.
      const [mirror] = await connection.query(
        `SELECT m.* FROM chat_messages m
         JOIN chat_threads t ON t.id = m.thread_id
         WHERE m.user_id = ? AND t.user_id = ? AND t.peer_user_id = ? AND t.kind = 'direct'
           AND m.client_message_id = ? AND m.sender_type = 'user'
           AND m.metadata ->> 'source' = 'direct' AND m.metadata ->> 'senderUserId' = ?
         FOR UPDATE OF m`,
        [row.peer_user_id, row.peer_user_id, userId, row.client_message_id, userId],
      );
      if (mirror) recalledCopies.push(mirror);
      if (mirror && !mirror.recalled_at) {
        [peerRow] = await connection.query(
          `UPDATE chat_messages m SET recalled_at = ?::timestamptz, content = '',
             metadata = (COALESCE(metadata, '{}'::jsonb) - 'mergedForward') || jsonb_build_object('recalledByUserId', ?::text)
           WHERE id = ? AND user_id = ? AND client_message_id = ?
             AND metadata ->> 'senderUserId' = ? AND recalled_at IS NULL
           RETURNING m.*, NOT (${visibleChatMessageSql("m")}) AS block_hidden`,
          [ownRow.recalled_at, userId, mirror.id, row.peer_user_id, row.client_message_id, userId],
        );
      }
    }
    const recalledAt = new Date(ownRow.recalled_at).toISOString();
    const quotedRows = await withdrawQuotedSnapshots(connection, recalledCopies, recalledAt, row.group_id);
    // Offline/reconnecting clients retrieve these changed snapshots through
    // the existing per-thread incremental sync as well as realtime delivery.
    if (!row.recalled_at || peerRow || groupDeliveries.length || quotedRows.length)
      await connection.query(
        "UPDATE chat_threads SET management_updated_at = clock_timestamp() WHERE id = ANY(?::text[])",
        [[...new Set([...recalledCopies, ...quotedRows].map(copy => copy.thread_id))]]);
    return {
      message: mapMessage(ownRow),
      originalChanged: !row.recalled_at,
      groupPinChangedUserIds,
      mentionedUserIds: [...new Set(recalledCopies
        .filter(copy => !copy.recalled_at && !copy.deleted_at && (copy.was_mention || copy.metadata?.mentionedCurrentUser === true))
        .map(copy => copy.user_id))],
      peerUserId: peerRow && !peerRow.block_hidden ? row.peer_user_id : null,
      peerMessage: peerRow && !peerRow.block_hidden ? mapMessage(peerRow) : null,
      groupDeliveries,
      quoteDeliveries: quotedRows.filter(quoted => !quoted.deleted_at && !quoted.block_hidden)
        .map(quoted => ({ userId: quoted.user_id, message: mapMessage(quoted) })),
    };
  });
}

function mapThreadState(row) {
  return {
    unreadSequence: Number(row.unread_delivered),
    readSequence: Number(row.unread_delivered) - Number(row.unread_count),
    pinned: Boolean(row.pinned),
    muted: Boolean(row.muted),
    manualUnread: Boolean(row.manual_unread),
    hidden: Boolean(row.hidden_at),
    historyRevision: Number(row.history_revision),
    preferencesRevision: Number(row.preferences_revision),
    ...(row.unread_mention_count != null ? {
      unreadMentionCount: Number(row.unread_mention_count),
      unreadMentionsUpdatedAt: row.unread_mentions_updated_at,
    } : {}),
    ...(Number(row.blocked_unread_count) > 0 ? { blockedUnreadCount: Number(row.blocked_unread_count) } : {}),
  };
}

async function threadState(runQuery, userId, threadId) {
  const [row] = await runQuery(`SELECT ${threadStateColumns}
    FROM chat_threads t WHERE t.user_id = ? AND t.id = ?`, [userId, threadId]);
  if (!row) throw new HttpError(404, "Thread not found");
  return mapThreadState(row);
}

export function getThreadStateForUser(userId, threadId) {
  return threadState(query, userId, threadId);
}

export async function getFirstUnreadGroupMention({ userId, threadId }) {
  // The unread cursor, history revision and target come from one snapshot.
  const [row] = await query(`SELECT t.history_revision, first_mention.id AS message_id, first_mention.unread_sequence
    FROM chat_threads t
    LEFT JOIN LATERAL (
      SELECT mention.id, mention.unread_sequence FROM chat_messages mention
      WHERE t.hidden_at IS NULL AND t.unread_count > 0 AND ${unreadGroupMention}
      ORDER BY mention.unread_sequence LIMIT 1
    ) first_mention ON TRUE
    WHERE t.user_id = ? AND t.id = ? AND t.kind = 'group'
      AND t.group_id IS NOT NULL AND t.agent_id IS NULL`, [userId, threadId]);
  if (!row) throw new HttpError(404, "Thread not found");
  return {
    historyRevision: Number(row.history_revision),
    target: row.message_id ? {
      messageId: row.message_id,
      unreadSequence: Number(row.unread_sequence),
    } : null,
  };
}

export async function markThreadReadForUser(userId, threadId, readThrough, baseRevision) {
  return withTransaction(async connection => {
    const [prior] = await connection.query(
      "SELECT id FROM chat_threads WHERE user_id = ? AND id = ? FOR NO KEY UPDATE",
      [userId, threadId],
    );
    if (!prior) throw new HttpError(404, "Thread not found");
    const state = await threadState(connection.query, userId, threadId);
    const nextRead = readThrough ?? state.unreadSequence;
    if (nextRead > state.unreadSequence) throw new HttpError(409, "Thread read position is ahead of delivery");

    const clearManual = state.manualUnread && baseRevision === state.preferencesRevision;
    if (nextRead <= state.readSequence && !clearManual) return { state, changed: false };
    await connection.query(
      `UPDATE chat_threads SET
        unread_count = ?,
        manual_unread = manual_unread AND NOT ?::boolean,
        preferences_revision = preferences_revision + ?,
        management_updated_at = clock_timestamp()
      WHERE id = ?`,
      [state.unreadSequence - Math.max(state.readSequence, nextRead), clearManual, Number(clearManual), threadId],
    );
    return { state: await threadState(connection.query, userId, threadId), changed: true };
  });
}

function preferencesChanged() {
  return new HttpError(409, "Thread preferences have changed", { code: "THREAD_PREFERENCES_CHANGED" });
}

export function setThreadPreferencesForUser(userId, threadId, {
  muted, pinned, manualUnread, baseRevision,
}) {
  const ordinaryOnly = pinned !== undefined || manualUnread !== undefined;
  return withTransaction(async connection => {
    const [row] = await connection.query(
      `UPDATE chat_threads
      SET muted = COALESCE(?::boolean, muted), pinned = COALESCE(?::boolean, pinned),
        manual_unread = COALESCE(?::boolean, manual_unread),
        preferences_revision = preferences_revision + 1, management_updated_at = clock_timestamp()
      WHERE user_id = ? AND id = ? AND (?::bigint IS NULL OR preferences_revision = ?::bigint)
      ${ordinaryOnly ? `AND ${manageableThread}` : ""}
      RETURNING id`,
      [muted ?? null, pinned ?? null, manualUnread ?? null, userId, threadId, baseRevision ?? null, baseRevision ?? null],
    );
    if (row) return threadState(connection.query, userId, threadId);
    const [exists] = await connection.query(
      `SELECT id FROM chat_threads WHERE user_id = ? AND id = ? ${ordinaryOnly ? `AND ${manageableThread}` : ""}`,
      [userId, threadId],
    );
    if (!exists) throw new HttpError(404, "Thread not found");
    throw preferencesChanged();
  });
}

export function hideThreadForUser(userId, threadId, baseRevision) {
  return withTransaction(async connection => {
    const [row] = await connection.query(
      `UPDATE chat_threads SET
        management_updated_at = CASE WHEN hidden_at IS NULL THEN clock_timestamp() ELSE management_updated_at END,
        preferences_revision = preferences_revision + (hidden_at IS NULL)::integer,
        hidden_at = COALESCE(hidden_at, clock_timestamp())
      WHERE user_id = ? AND id = ? AND ${manageableThread} AND preferences_revision = ?
      RETURNING id`,
      [userId, threadId, baseRevision],
    );
    if (row) return threadState(connection.query, userId, threadId);
    const [exists] = await connection.query(
      `SELECT id FROM chat_threads WHERE user_id = ? AND id = ? AND ${manageableThread}`,
      [userId, threadId],
    );
    if (!exists) throw new HttpError(404, "Thread not found");
    throw preferencesChanged();
  });
}

export async function clearThreadHistoryForUser(userId, threadId, baseRevision) {
  return withTransaction(async connection => {
    const [thread] = await connection.query(
      `SELECT group_id, peer_user_id FROM chat_threads WHERE user_id = ? AND id = ? AND ${manageableThread}`,
      [userId, threadId],
    );
    if (!thread) throw new HttpError(404, "Thread not found");
    // Share the established conversation lock with sends, recalls and forwards.
    await lockThreadConversation(connection, userId, thread);
    const [row] = await connection.query(
      `UPDATE chat_threads SET
        unread_count = 0, manual_unread = false, history_revision = history_revision + 1,
        preferences_revision = preferences_revision + 1, management_updated_at = clock_timestamp()
      WHERE user_id = ? AND id = ? AND ${manageableThread} AND preferences_revision = ?
      RETURNING id`,
      [userId, threadId, baseRevision],
    );
    if (!row) throw preferencesChanged();
    // Keep the rows and request keys so retries cannot recreate cleared data.
    await connection.query(
      `UPDATE chat_messages SET deleted_at = clock_timestamp()
       WHERE thread_id = ? AND deleted_at IS NULL`,
      [threadId],
    );
    return threadState(connection.query, userId, threadId);
  });
}

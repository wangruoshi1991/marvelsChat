import crypto from "node:crypto";
import { historyCreatedAtColumn } from "./chat-message-history.js";
import { query, withTransaction } from "./db.js";
import { activeGroupMemberMute, assertGroupMemberCanSend } from "./group-member-mute.js";
import { HttpError } from "./http-error.js";
import { getThreadWithMessagesForUser, insertHumanMessageCopy } from "./message-repository.js";
import { createNotification, NOTIFICATION_KINDS } from "./notification-service.js";
import { mapMessage } from "./repository-mappers.js";
import { lockSocialVisibility, noBlockBetweenSql, visibleChatMessageSql } from "./social-block-access.js";

const fingerprint = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const maxMembers = 50;
const muteDurationSeconds = { "10m": 600, "1h": 3600, "24h": 86400, "7d": 604800, clear: null };
export const groupNotFound = () => new HttpError(404, "群聊不存在或你已不在群聊中。", { code: "GROUP_NOT_FOUND" });
const permissionRequired = () => new HttpError(403, "你没有执行此群聊操作的权限。", { code: "GROUP_PERMISSION_REQUIRED" });

async function assertGroupFriends(connection, userId, peers) {
  const rows = await connection.query(`
    WITH selection AS (SELECT ?::bpchar AS actor, unnest(?::bpchar[]) AS peer)
    SELECT r.id FROM selection s
    JOIN users u ON u.id = s.peer AND u.status = 'active'
    JOIN social_relationships r ON r.relation_type = 'friend' AND r.status = 'active'
      AND ((r.follower_user_id = s.actor AND r.followed_user_id = s.peer)
        OR (r.follower_user_id = s.peer AND r.followed_user_id = s.actor))
    WHERE ${noBlockBetweenSql("s.actor", "s.peer")}
    ORDER BY r.id FOR SHARE OF r`, [userId, peers]);
  if (rows.length !== peers.length * 2)
    throw new HttpError(403, "只能邀请当前好友加入群聊。", { code: "GROUP_FRIEND_REQUIRED" });
}

export async function joinGroup(connection, { id, title, revision }, userId, memberCount) {
  await connection.query(`INSERT INTO chat_group_members(group_id, user_id) VALUES (?, ?)
    ON CONFLICT (group_id, user_id) DO UPDATE
    SET joined_at = clock_timestamp(), left_at = NULL, role = 'member', departure_reason = 'left', muted_until = NULL`,
  [id, userId]);
  await connection.query(`INSERT INTO chat_threads(id, user_id, title, status_text, avatar_text, kind, group_id, group_management_revision)
    VALUES (?, ?, ?, ?, '群', 'group', ?, ?)
    ON CONFLICT (user_id, group_id) WHERE group_id IS NOT NULL DO UPDATE
    SET hidden_at = NULL,
      preferences_revision = chat_threads.preferences_revision + CASE WHEN chat_threads.hidden_at IS NULL THEN 0 ELSE 1 END`,
  [crypto.randomUUID(), userId, title, `${memberCount} 人群聊`, id, revision]);
}

export async function createGroupChat({ userId, title, memberUserIds, idempotencyKey, windowed = false }) {
  const peers = [...new Set(memberUserIds)].sort();
  if (peers.includes(userId) || peers.length !== memberUserIds.length || peers.length < 2 || peers.length >= maxMembers)
    throw new HttpError(400, "请选择 2–49 位不同好友。", { code: "GROUP_MEMBERS_INVALID" });
  const requestHash = fingerprint([title, peers]);
  const result = await withTransaction(async connection => {
    // Serialize per creator so a retry cannot create another group or membership set.
    const [creator] = await connection.query("SELECT id FROM users WHERE id = ? AND status = 'active' FOR UPDATE", [userId]);
    if (!creator) throw permissionRequired();
    const [previous] = await connection.query("SELECT * FROM chat_groups WHERE creator_user_id = ? AND idempotency_key = ?", [userId, idempotencyKey]);
    if (previous) {
      if (previous.request_fingerprint !== requestHash) throw new HttpError(409, "群聊提交标识已被其他请求使用。");
      return { groupId: previous.id, created: false };
    }
    await assertGroupFriends(connection, userId, peers);
    const groupId = crypto.randomUUID();
    const [group] = await connection.query(`INSERT INTO chat_groups(id, creator_user_id, owner_user_id, title, idempotency_key, request_fingerprint)
      VALUES (?, ?, ?, ?, ?, ?) RETURNING id, title, management_revision AS revision`, [groupId, userId, userId, title, idempotencyKey, requestHash]);
    for (const memberId of [userId, ...peers]) {
      await joinGroup(connection, group, memberId, peers.length + 1);
    }
    return { groupId, created: true };
  });
  const threads = await query("SELECT id, user_id FROM chat_threads WHERE group_id = ?", [result.groupId]);
  const threadId = threads.find(t => t.user_id === userId).id;
  const history = await getThreadWithMessagesForUser(userId, threadId, [], windowed);
  return { ...result, ...history, recipients: threads.map(t => t.user_id) };
}

async function readGroupDetails(runQuery, userId, groupId) {
  const [group] = await runQuery(`
    SELECT g.id, g.title, g.announcement, g.management_revision AS revision,
      g.announcement_version AS "announcementVersion",
      (g.announcement <> '' AND g.announcement_version > requester.announcement_read_version) AS "announcementUnread",
      CASE WHEN g.owner_user_id = requester.user_id THEN 'owner' ELSE requester.role END AS role,
      roster.members
    FROM chat_groups g
    JOIN chat_group_members requester ON requester.group_id = g.id AND requester.user_id = ? AND requester.left_at IS NULL
    JOIN users account ON account.id = requester.user_id AND account.status = 'active'
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.user_id,
        'name', COALESCE(m.group_nickname, NULLIF(p.nickname, ''), u.display_name),
        'nickname', m.group_nickname,
        'profileName', COALESCE(NULLIF(p.nickname, ''), u.display_name),
        'aiId', CASE WHEN m.user_id = requester.user_id OR v.show_ai_id IS NOT FALSE THEN u.ai_id_random ELSE '' END,
        'mentionable', u.status = 'active',
        'avatarText', COALESCE(NULLIF(p.avatar_text, ''), left(u.display_name, 1)),
        'role', CASE WHEN g.owner_user_id = m.user_id THEN 'owner' ELSE m.role END
      ) || CASE WHEN m.user_id = requester.user_id OR (
        m.user_id IS DISTINCT FROM g.owner_user_id
        AND (requester.user_id = g.owner_user_id OR (requester.role = 'admin' AND m.role = 'member'))
      ) THEN jsonb_build_object(
        'mutedUntil', to_char((${activeGroupMemberMute("m.muted_until")}) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
      ) ELSE '{}'::jsonb END ORDER BY m.joined_at, m.user_id) AS members
      FROM chat_group_members m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN user_profiles p ON p.user_id = m.user_id
      LEFT JOIN profile_visibility v ON v.user_id = m.user_id
      WHERE m.group_id = g.id AND m.left_at IS NULL
    ) roster
    WHERE g.id = ?`, [userId, groupId]);
  if (!group) throw groupNotFound();
  return {
    ...group, revision: Number(group.revision), announcementVersion: Number(group.announcementVersion), maxMembers,
    canDisband: group.role === "owner",
  };
}

export const getGroupDetails = ({ userId, groupId }) => readGroupDetails(query, userId, groupId);

export async function getGroupMembers(input) {
  const { members } = await getGroupDetails(input);
  return members.map(({ id, name, avatarText }) => ({ id, name, avatarText }));
}

export async function refreshGroupProjection(connection, groupId, departedUserId = null) {
  const rows = await connection.query("SELECT affected_user_id FROM refresh_chat_group_management(?, ?)", [groupId, departedUserId]);
  return rows.map(row => row.affected_user_id);
}

export async function lockGroupDetails(connection, userId, groupId) {
  const [group] = await connection.query(`
    SELECT g.id FROM chat_groups g
    JOIN chat_group_members m ON m.group_id = g.id AND m.user_id = ? AND m.left_at IS NULL
    JOIN users u ON u.id = m.user_id AND u.status = 'active'
    WHERE g.id = ? FOR UPDATE OF g`, [userId, groupId]);
  if (!group) throw groupNotFound();
  // Read again after waiting for the lock. The caller may have been removed
  // while its first statement still saw the preceding membership snapshot.
  return readGroupDetails(connection.query, userId, groupId);
}

export function assertGroupManager(group) {
  if (group.role === 'member') throw permissionRequired();
}

function assertGroupOwner(group) {
  if (group.role !== 'owner') throw permissionRequired();
}

function assertGroupRevision(group, baseRevision) {
  if (group.revision !== baseRevision)
    throw new HttpError(409, "群聊资料已变化，请刷新后重试。", { code: "GROUP_STATE_CHANGED" });
}

async function mutateGroup({ userId, groupId, baseRevision }, authorize, mutate) {
  return withTransaction(async connection => {
    const group = await lockGroupDetails(connection, userId, groupId);
    authorize?.(group);
    assertGroupRevision(group, baseRevision);
    const { changed, departedUserId, announcementChanged } = await mutate(connection, group);
    if (!changed) return { group, recipients: [] };
    const recipients = await refreshGroupProjection(connection, groupId, departedUserId);
    const updated = await readGroupDetails(connection.query, userId, groupId);
    if (!announcementChanged) return { group: updated, recipients };
    const activeMembers = new Set(updated.members.filter(member => member.mentionable).map(member => member.id));
    return { group: updated, recipients: recipients.filter(id => activeMembers.has(id)) };
  });
}

export function updateGroupDetails(input) {
  return mutateGroup(input, assertGroupManager, async (connection, group) => {
    const { title = group.title, announcement = group.announcement } = input;
    if (title === group.title && announcement === group.announcement) return { changed: false };
    if (announcement === group.announcement) {
      await connection.query("UPDATE chat_groups SET title = ? WHERE id = ?", [title, group.id]);
      return { changed: true };
    }
    const [updated] = await connection.query(
      `UPDATE chat_groups SET title = ?, announcement = ?,
       announcement_version = announcement_version + 1, announcement_updated_at = clock_timestamp()
       WHERE id = ? RETURNING announcement_version`,
      [title, announcement, group.id],
    );
    if (announcement !== "") {
      await connection.query(
        "UPDATE chat_group_members SET announcement_read_version = ? WHERE group_id = ? AND user_id = ?",
        [updated.announcement_version, group.id, input.userId],
      );
    }
    return { changed: true, announcementChanged: true };
  });
}

export function updateOwnGroupNickname(input) {
  return mutateGroup(input, null, async (connection, group) => {
    const nickname = input.nickname || null;
    const member = requireGroupMember(group, input.userId);
    if (member.nickname === nickname) return { changed: false };
    await connection.query("UPDATE chat_group_members SET group_nickname = ? WHERE group_id = ? AND user_id = ?",
      [nickname, group.id, input.userId]);
    return { changed: true };
  });
}

export function inviteGroupMembers(input) {
  return mutateGroup(input, assertGroupManager, async (connection, group) => {
    const peers = [...new Set(input.memberUserIds)].sort();
    if (peers.includes(input.userId) || peers.length !== input.memberUserIds.length)
      throw new HttpError(400, "请选择不同的好友。", { code: "GROUP_MEMBERS_INVALID" });
    const currentMembers = new Set(group.members.map(member => member.id));
    if (peers.some(peerId => currentMembers.has(peerId)))
      throw new HttpError(409, "选中的好友已在群聊中。", { code: "GROUP_MEMBER_ALREADY_ACTIVE" });
    const memberCount = currentMembers.size + peers.length;
    if (memberCount > maxMembers)
      throw new HttpError(409, "群聊最多可有 50 名成员。", { code: "GROUP_MEMBER_LIMIT" });
    await assertGroupFriends(connection, input.userId, peers);
    for (const peerId of peers) await joinGroup(connection, group, peerId, memberCount);
    return { changed: true };
  });
}

function requireGroupMember(group, userId) {
  const member = group.members.find(candidate => candidate.id === userId);
  if (!member) throw new HttpError(404, "该用户已不在群聊中。", { code: "GROUP_MEMBER_NOT_FOUND" });
  return member;
}

function assertCanManageGroupMember(group, userId, target) {
  if (target.id === userId || target.role === 'owner' || (group.role === 'admin' && target.role === 'admin'))
    throw permissionRequired();
}

async function departGroup(connection, groupId, userId, reason) {
  await connection.query(`UPDATE chat_group_members
    SET left_at = clock_timestamp(), departure_reason = ?, role = 'member', muted_until = NULL
    WHERE group_id = ? AND user_id = ?`, [reason, groupId, userId]);
}

export function removeGroupMember(input) {
  return mutateGroup(input, assertGroupManager, async (connection, group) => {
    const target = requireGroupMember(group, input.memberUserId);
    assertCanManageGroupMember(group, input.userId, target);
    await departGroup(connection, group.id, target.id, 'removed');
    return { changed: true, departedUserId: target.id };
  });
}

export function updateGroupMemberMute(input) {
  return mutateGroup(input, assertGroupManager, async (connection, group) => {
    const target = requireGroupMember(group, input.memberUserId);
    assertCanManageGroupMember(group, input.userId, target);
    const seconds = muteDurationSeconds[input.duration];
    const [change] = await connection.query(`UPDATE chat_group_members
      SET muted_until = clock_timestamp() + (?::integer * INTERVAL '1 second')
      WHERE group_id = ? AND user_id = ? AND (?::integer IS NOT NULL OR muted_until IS NOT NULL)
      RETURNING user_id`, [seconds, group.id, target.id, seconds]);
    return { changed: Boolean(change) };
  });
}

export function updateGroupMemberRole(input) {
  return mutateGroup(input, assertGroupOwner, async (connection, group) => {
    const target = requireGroupMember(group, input.memberUserId);
    if (target.role === 'owner') throw permissionRequired();
    if (target.role === input.role) return { changed: false };
    await connection.query("UPDATE chat_group_members SET role = ? WHERE group_id = ? AND user_id = ?", [input.role, group.id, target.id]);
    return { changed: true };
  });
}

export function transferGroupOwnership(input) {
  return mutateGroup(input, assertGroupOwner, async (connection, group) => {
    const target = requireGroupMember(group, input.memberUserId);
    if (target.role === 'owner') return { changed: false };
    const [eligible] = await connection.query("SELECT id FROM users WHERE id = ? AND status = 'active'", [target.id]);
    if (!eligible) throw new HttpError(409, "该成员的账号当前不可用。", { code: "GROUP_MEMBER_UNAVAILABLE" });
    await connection.query("UPDATE chat_group_members SET role = 'member' WHERE group_id = ? AND user_id IN (?, ?)", [group.id, input.userId, target.id]);
    await connection.query("UPDATE chat_groups SET owner_user_id = ? WHERE id = ?", [target.id, group.id]);
    return { changed: true };
  });
}

export function listActiveGroupMessageRecipients(connection, groupId, senderId = null) {
  return connection.query(`SELECT t.id, t.user_id, m.role, g.management_revision,
      ${activeGroupMemberMute("m.muted_until")} AS muted_until,
      COALESCE(m.group_nickname, NULLIF(p.nickname, ''), u.display_name) AS display_name
    FROM chat_group_members m
    JOIN chat_groups g ON g.id = m.group_id
    JOIN chat_threads t ON t.group_id = m.group_id AND t.user_id = m.user_id
    JOIN users u ON u.id = m.user_id AND u.status = 'active'
    LEFT JOIN user_profiles p ON p.user_id = m.user_id
    ${senderId ? "CROSS JOIN (SELECT ?::bpchar AS id) sender" : ""}
    WHERE m.group_id = ? AND m.left_at IS NULL
      ${senderId ? `AND ${noBlockBetweenSql("sender.id", "m.user_id")}` : ""}
    ORDER BY t.user_id`, senderId ? [senderId, groupId] : [groupId]);
}

export function lockGroupRecipientThreads(connection, recipients) {
  // Acquire the same locks in recipient order before assigning message times.
  // Waiting on a later recipient after writing an earlier copy can put that
  // uncommitted copy behind an incremental-sync cursor.
  return connection.query(`SELECT id FROM chat_threads WHERE id = ANY(?::bpchar[])
    ORDER BY user_id FOR NO KEY UPDATE`, [recipients.map(({ id }) => id)]);
}

function validateGroupMentions(mentions, content, senderUserId, members, canMentionAll) {
  const mentionedUsers = new Set();
  if (!mentions.length) return mentionedUsers;
  const names = new Map(members.map(member => [member.user_id, member.display_name]));
  let previousEnd = 0;
  for (const { userId, start, end } of mentions) {
    if (userId === senderUserId || start < previousEnd || end <= start || end > content.length || content[start] !== '@')
      throw new HttpError(400, "群聊提及的位置无效。", { code: "GROUP_MENTION_INVALID" });
    const label = content.slice(start, end);
    if (userId === "all") {
      if (mentionedUsers.has("all") || !["@全体成员", "@All members"].includes(label))
        throw new HttpError(400, "全体成员提及的格式无效。", { code: "GROUP_MENTION_INVALID" });
      if (!canMentionAll)
        throw new HttpError(403, "只有群主和管理员可以提及全体成员。", { code: "GROUP_MENTION_ALL_PERMISSION_REQUIRED" });
    } else if (!names.has(userId) || label !== `@${names.get(userId)}`) {
      throw new HttpError(409, "提及的成员或昵称已变化，请重新选择。", { code: "GROUP_MENTION_INVALID" });
    }
    mentionedUsers.add(userId);
    previousEnd = end;
  }
  return mentionedUsers;
}

/** All member copies commit together. Sender identity is never the local thread owner. */
export async function sendGroupMessage({ userId, threadId, content, clientMessageId, requestFingerprint, mentions = [], metadata = {}, admitNewMessage }) {
  return withTransaction(async connection => {
    const [thread] = await connection.query("SELECT group_id FROM chat_threads WHERE id = ? AND user_id = ? AND kind = 'group'", [threadId, userId]);
    if (!thread?.group_id) throw new HttpError(404, "群聊不存在。");
    const [group] = await connection.query("SELECT owner_user_id FROM chat_groups WHERE id = ? FOR UPDATE", [thread.group_id]);
    if (!group) throw groupNotFound();
    await lockSocialVisibility(connection, [userId], true);
    const members = await listActiveGroupMessageRecipients(connection, thread.group_id, userId);
    const sender = members.find(member => member.user_id === userId);
    if (!sender) throw new HttpError(403, "你已退出群聊。");
    const [existing] = await connection.query(`SELECT *, ${historyCreatedAtColumn} FROM chat_messages
      WHERE thread_id = ? AND client_message_id = ?`, [threadId, clientMessageId]);
    if (existing) {
      if (existing.metadata?.source !== 'app' || existing.metadata?.senderUserId !== userId || existing.metadata?.requestFingerprint !== requestFingerprint)
        throw new HttpError(409, "消息标识已被其他请求使用。");
      if (existing.deleted_at) throw new HttpError(409, "这条消息已删除，不能重发。");
      return { message: mapMessage(existing), deliveries: [], reused: true };
    }
    assertGroupMemberCanSend(sender);
    const canMentionAll = group.owner_user_id === userId || sender.role === "admin";
    const mentionedUsers = validateGroupMentions(mentions, content, userId, members, canMentionAll);
    admitNewMessage?.();
    await lockGroupRecipientThreads(connection, members);
    const deliveries = [];
    let message;
    for (const member of members) {
      const own = member.user_id === userId;
      let memberMetadata = metadata;
      if (metadata.replyTo?.messageId) {
        const [target] = await connection.query(`SELECT client_message_id, metadata FROM chat_messages m
          WHERE id = ? AND thread_id = ? AND recalled_at IS NULL AND deleted_at IS NULL
            AND ${visibleChatMessageSql("m")}`, [metadata.replyTo.messageId, threadId]);
        if (!target) throw new HttpError(404, "回复目标不存在或已撤回。");
        const [localTarget] = await connection.query(`SELECT id FROM chat_messages m WHERE thread_id = ? AND client_message_id = ?
          AND metadata ->> 'senderUserId' = ? AND recalled_at IS NULL AND deleted_at IS NULL
          AND ${visibleChatMessageSql("m")}`, [member.id, target.client_message_id, target.metadata?.senderUserId]);
        memberMetadata = { ...metadata, replyTo: localTarget
          ? { ...metadata.replyTo, messageId: localTarget.id }
          : { unavailable: true } };
      }
      const copy = await insertHumanMessageCopy(connection, {
        userId: member.user_id,
        threadId: member.id,
        senderName: sender.display_name,
        content,
        metadata: {
          ...memberMetadata,
          source: own ? "app" : "group",
          groupId: thread.group_id,
          senderUserId: userId,
          requestFingerprint,
          ...(mentions.length ? { groupMentions: mentions } : {}),
          ...(!own && (mentionedUsers.has("all") || mentionedUsers.has(member.user_id)) ? { mentionedCurrentUser: true } : {}),
        },
        clientMessageId,
        countUnread: !own,
        groupReceiptRecipientCount: own ? members.length - 1 : null,
      });
      if (own) message = copy;
      else deliveries.push({ userId: member.user_id, message: copy });
    }
    return { message, deliveries, reused: false };
  });
}

export async function leaveGroupChat({ userId, groupId }) {
  return withTransaction(async connection => {
    const group = await lockGroupDetails(connection, userId, groupId);
    if (group.role === 'owner' && group.members.length > 1)
      throw new HttpError(409, "退出前请先转让群主。", { code: "GROUP_OWNER_TRANSFER_REQUIRED" });
    await departGroup(connection, groupId, userId, 'left');
    if (group.role === 'owner') await connection.query("UPDATE chat_groups SET owner_user_id = NULL WHERE id = ?", [groupId]);
    const recipients = await refreshGroupProjection(connection, groupId, userId);
    return { ok: true, groupManagementRevision: group.revision + 1, recipients };
  });
}

export async function disbandGroupChat({ userId, groupId, baseRevision }) {
  // A concurrent account deletion can hold a user lock while waiting for the
  // group. Retry only rolled-back transactions (including their notice rows).
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await withTransaction(async connection => {
        const group = await lockGroupDetails(connection, userId, groupId);
        assertGroupOwner(group);
        assertGroupRevision(group, baseRevision);

        // Match refreshGroupProjection: obtain every thread lock before
        // assigning an incremental-sync timestamp to any of these changes.
        await connection.query(`SELECT t.id FROM chat_threads t
          JOIN chat_group_members m ON m.group_id = t.group_id AND m.user_id = t.user_id
          WHERE t.group_id = ? AND m.left_at IS NULL ORDER BY t.user_id FOR NO KEY UPDATE OF t`, [groupId]);
        const [{ management_revision }] = await connection.query(`UPDATE chat_groups
          SET owner_user_id = NULL, management_revision = management_revision + 1
          WHERE id = ? RETURNING management_revision`, [groupId]);
        const departed = await connection.query(`WITH departures AS (
          UPDATE chat_group_members
          SET left_at = statement_timestamp(), departure_reason = 'left', role = 'member', muted_until = NULL
          WHERE group_id = ? AND left_at IS NULL RETURNING user_id
        )
        UPDATE chat_threads t SET status_text = '群聊已解散',
          group_management_revision = ?, management_updated_at = clock_timestamp()
        FROM departures d WHERE t.group_id = ? AND t.user_id = d.user_id RETURNING t.user_id`,
        [groupId, management_revision, groupId]);
        await connection.query("DELETE FROM chat_group_join_codes WHERE group_id = ?", [groupId]);
        const rejected = await connection.query(`UPDATE chat_group_join_requests
          SET status = 'rejected', updated_at = clock_timestamp()
          WHERE group_id = ? AND status = 'pending' RETURNING id, applicant_user_id, group_title`, [groupId]);

        const recipients = departed.map(row => row.user_id);
        const notifications = [];
        for (const member of group.members) {
          notifications.push(await createNotification({
            userId: member.id,
            kind: NOTIFICATION_KINDS.GROUP_DISBANDED,
            targetType: 'group_chat', targetId: groupId,
            payload: { groupTitle: group.title },
          }, connection.query));
        }
        for (const request of rejected) {
          notifications.push(await createNotification({
            userId: request.applicant_user_id,
            kind: NOTIFICATION_KINDS.GROUP_JOIN_REJECTED,
            targetType: 'group_join_request', targetId: request.id,
            payload: { groupTitle: request.group_title, groupDisbanded: true },
          }, connection.query));
        }
        const managerIds = group.members.filter(member => member.role !== 'member').map(member => member.id);
        return { ok: true, groupManagementRevision: Number(management_revision), recipients, notifications, managerIds };
      });
    } catch (error) {
      if (attempt === 2 || !["40P01", "40001"].includes(error?.code)) throw error;
    }
  }
}

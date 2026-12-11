import { randomUUID } from "node:crypto";
import { createPlainToken, hashToken } from "./auth.js";
import { query, withTransaction } from "./db.js";
import {
  assertGroupManager, getGroupDetails, joinGroup, lockGroupDetails, refreshGroupProjection,
} from "./group-chat-repository.js";
import { HttpError } from "./http-error.js";
import { createNotification, NOTIFICATION_KINDS } from "./notification-service.js";

const maxPendingPerGroup = 50;
const maxPendingPerAccount = 20;
const applicantListLimit = 100;
const managerTaskListLimit = 100;

const codeInvalid = () => new HttpError(404, "群二维码无效或已过期，请向管理员索取新的二维码。", { code: "GROUP_JOIN_CODE_INVALID" });
const requestNotFound = () => new HttpError(404, "入群申请不存在。", { code: "GROUP_JOIN_REQUEST_NOT_FOUND" });
const requestResolved = () => new HttpError(409, "申请状态已变化，请刷新后查看。", { code: "GROUP_JOIN_REQUEST_RESOLVED" });
const alreadyMember = () => new HttpError(409, "你已经在群聊中。", { code: "GROUP_MEMBER_ALREADY_ACTIVE" });
const applicantUnavailable = () => new HttpError(409, "申请人的账号当前不可用。", { code: "GROUP_JOIN_APPLICANT_UNAVAILABLE" });

const codeStatus = (expiresAt = null) => ({ active: expiresAt !== null, expiresAt });

function publicRequest(row) {
  return {
    id: row.id,
    groupTitle: row.group_title,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    threadId: row.thread_id ?? null,
  };
}

function managerRequest(row) {
  return {
    ...publicRequest(row),
    applicant: { id: row.applicant_user_id, displayName: row.display_name },
  };
}

async function withGroupManager({ userId, groupId }, operation) {
  return withTransaction(async connection => {
    const group = await lockGroupDetails(connection, userId, groupId);
    assertGroupManager(group);
    return operation(connection);
  });
}

const activeGroupManagers = `
  FROM chat_groups g
  JOIN chat_group_members manager ON manager.group_id = g.id AND manager.left_at IS NULL
    AND (manager.user_id = g.owner_user_id OR manager.role = 'admin')
  JOIN users account ON account.id = manager.user_id AND account.status = 'active'`;

async function listGroupManagerIds(runQuery, groupId) {
  const rows = await runQuery(`SELECT manager.user_id ${activeGroupManagers} WHERE g.id = ?`, [groupId]);
  return rows.map(row => row.user_id);
}

export const getGroupJoinCode = input => withGroupManager(input, async connection => {
  const [row] = await connection.query(`
    SELECT expires_at FROM chat_group_join_codes
    WHERE group_id = ? AND expires_at > statement_timestamp()`, [input.groupId]);
  return codeStatus(row?.expires_at);
});

export const issueGroupJoinCode = input => withGroupManager(input, async connection => {
  const code = createPlainToken();
  const [row] = await connection.query(`
    INSERT INTO chat_group_join_codes (group_id, code_hash, expires_at)
    VALUES (?, ?, statement_timestamp() + interval '24 hours')
    ON CONFLICT (group_id) DO UPDATE SET code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at
    RETURNING expires_at`, [input.groupId, hashToken(code)]);
  return { code, expiresAt: row.expires_at };
});

export const revokeGroupJoinCode = input => withGroupManager(input, async connection => {
  await connection.query("DELETE FROM chat_group_join_codes WHERE group_id = ?", [input.groupId]);
  return codeStatus();
});

async function lookupCode(runQuery, digest, userId) {
  const [group] = await runQuery(`
    SELECT g.id, g.title, member.user_id AS active_member
    FROM chat_group_join_codes code
    JOIN chat_groups g ON g.id = code.group_id
    LEFT JOIN chat_group_members member ON member.group_id = g.id AND member.user_id = ?
      AND member.left_at IS NULL
    WHERE code.code_hash = ? AND code.expires_at > statement_timestamp()
      AND EXISTS (
        SELECT 1 FROM chat_group_members manager
        JOIN users account ON account.id = manager.user_id AND account.status = 'active'
        WHERE manager.group_id = g.id AND manager.left_at IS NULL
          AND (manager.user_id = g.owner_user_id OR manager.role = 'admin')
      )`, [userId, digest]);
  if (!group) throw codeInvalid();
  if (group.active_member) throw alreadyMember();
  return group;
}

export async function previewGroupJoinCode({ code, userId }) {
  const group = await lookupCode(query, hashToken(code), userId);
  return { groupTitle: group.title };
}

export function submitGroupJoinRequest({ code, userId }) {
  const digest = hashToken(code);
  return withTransaction(async connection => {
    // Serialize requests across groups for this applicant's pending quota.
    await connection.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`group-join-applicant:${userId}`]);
    const [account] = await connection.query("SELECT id FROM users WHERE id = ? AND status = 'active' FOR SHARE", [userId]);
    if (!account) throw applicantUnavailable();
    const [candidate] = await connection.query("SELECT group_id FROM chat_group_join_codes WHERE code_hash = ?", [digest]);
    if (!candidate) throw codeInvalid();
    await connection.query("SELECT id FROM chat_groups WHERE id = ? FOR UPDATE", [candidate.group_id]);
    // The QR could have expired or been replaced while this request waited.
    const group = await lookupCode(connection.query, digest, userId);
    const [previous] = await connection.query(`
      SELECT * FROM chat_group_join_requests
      WHERE group_id = ? AND applicant_user_id = ? AND status = 'pending' FOR UPDATE`, [group.id, userId]);
    if (previous) return { request: publicRequest(previous), created: false, managerIds: [] };
    const [counts] = await connection.query(`
      SELECT
        (SELECT count(*) FROM chat_group_join_requests WHERE group_id = ? AND status = 'pending') AS group_count,
        (SELECT count(*) FROM chat_group_join_requests WHERE applicant_user_id = ? AND status = 'pending') AS applicant_count`,
    [group.id, userId]);
    if (Number(counts.group_count) >= maxPendingPerGroup)
      throw new HttpError(409, "该群待处理的入群申请已满，请稍后重试。", { code: "GROUP_JOIN_PENDING_LIMIT" });
    if (Number(counts.applicant_count) >= maxPendingPerAccount)
      throw new HttpError(409, "你的待处理申请已满，请先处理已有申请。", { code: "GROUP_JOIN_PENDING_LIMIT" });
    const [created] = await connection.query(`
      INSERT INTO chat_group_join_requests (id, group_id, applicant_user_id, group_title)
      VALUES (?, ?, ?, ?) RETURNING *`, [randomUUID(), group.id, userId, group.title]);
    return {
      request: publicRequest(created),
      created: true,
      managerIds: await listGroupManagerIds(connection.query, group.id),
    };
  });
}

export async function listApplicantGroupJoinRequests({ userId }) {
  const rows = await query(`
    SELECT r.*, thread.id AS thread_id
    FROM chat_group_join_requests r
    LEFT JOIN chat_group_members m ON r.status = 'approved' AND m.group_id = r.group_id
      AND m.user_id = r.applicant_user_id AND m.left_at IS NULL
    LEFT JOIN chat_threads thread ON thread.group_id = m.group_id AND thread.user_id = m.user_id
    WHERE r.applicant_user_id = ?
    ORDER BY (r.status = 'pending') DESC, r.updated_at DESC, r.id DESC LIMIT ?`, [userId, applicantListLimit]);
  return rows.map(publicRequest);
}

async function changeRequestStatus(connection, requestId, status) {
  const [updated] = await connection.query(`
    UPDATE chat_group_join_requests SET status = ?, updated_at = clock_timestamp()
    WHERE id = ? RETURNING status, updated_at`, [status, requestId]);
  return updated;
}

export function cancelGroupJoinRequest({ userId, requestId }) {
  return withTransaction(async connection => {
    const [row] = await connection.query(`
      SELECT * FROM chat_group_join_requests WHERE id = ? AND applicant_user_id = ? FOR UPDATE`, [requestId, userId]);
    if (!row) throw requestNotFound();
    if (row.status === 'cancelled') return { request: publicRequest(row), managerIds: [] };
    if (row.status !== 'pending') throw requestResolved();
    const updated = await changeRequestStatus(connection, requestId, 'cancelled');
    return {
      request: publicRequest({ ...row, ...updated }),
      managerIds: await listGroupManagerIds(connection.query, row.group_id),
    };
  });
}

export async function listGroupJoinTaskRequests({ userId }) {
  // Both queues come from one SQL snapshot, so a concurrent decision cannot
  // make a request disappear from or appear twice in the response.
  const rows = await query(`
    WITH eligible_requests AS NOT MATERIALIZED (
      SELECT r.*, COALESCE(NULLIF(p.nickname, ''), u.display_name) AS display_name
      ${activeGroupManagers}
      JOIN chat_group_join_requests r ON r.group_id = g.id
      JOIN users u ON u.id = r.applicant_user_id
      LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE manager.user_id = ?
    )
    SELECT * FROM (
      (SELECT * FROM eligible_requests WHERE status = 'pending'
        ORDER BY created_at DESC, id DESC LIMIT ?)
      UNION ALL
      (SELECT * FROM eligible_requests WHERE status IN ('approved', 'rejected')
        ORDER BY updated_at DESC, id DESC LIMIT ?)
    ) listed
    ORDER BY (status = 'pending') DESC,
      CASE WHEN status = 'pending' THEN created_at ELSE updated_at END DESC, id DESC`,
  [userId, managerTaskListLimit, managerTaskListLimit]);
  const requests = [];
  const resolvedRequests = [];
  for (const row of rows) {
    const request = { ...managerRequest(row), groupId: row.group_id };
    (row.status === 'pending' ? requests : resolvedRequests).push(request);
  }
  return { requests, resolvedRequests };
}

const managerRequestsQuery = `
  SELECT r.*, COALESCE(NULLIF(p.nickname, ''), u.display_name) AS display_name
  FROM chat_group_join_requests r
  JOIN users u ON u.id = r.applicant_user_id
  LEFT JOIN user_profiles p ON p.user_id = u.id
  WHERE r.group_id = ?`;

export const listManagerGroupJoinRequests = input => withGroupManager(input, async connection => {
  const rows = await connection.query(`${managerRequestsQuery}
    AND r.status = 'pending' ORDER BY r.created_at, r.id`, [input.groupId]);
  return rows.map(managerRequest);
});

export async function decideGroupJoinRequest({ userId, groupId, requestId, decision }) {
  const status = decision === 'approve' ? 'approved' : 'rejected';
  // Approval must lock the applicant before the group, matching account deletion.
  if (status === 'approved') assertGroupManager(await getGroupDetails({ userId, groupId }));
  return withTransaction(async connection => {
    const [account] = status === 'approved' ? await connection.query(`
      SELECT u.id FROM users u
      JOIN chat_group_join_requests r ON r.applicant_user_id = u.id
      WHERE r.group_id = ? AND r.id = ? AND u.status = 'active'
      FOR SHARE OF u`, [groupId, requestId]) : [];
    const group = await lockGroupDetails(connection, userId, groupId);
    assertGroupManager(group);
    const [row] = await connection.query(`${managerRequestsQuery} AND r.id = ? FOR UPDATE OF r`, [groupId, requestId]);
    if (!row) throw requestNotFound();
    if (row.status === status)
      return { request: managerRequest(row), recipients: [], notification: null, managerIds: [] };
    if (row.status !== 'pending') throw requestResolved();
    let recipients = [];
    if (status === 'approved') {
      if (!account) throw applicantUnavailable();
      // A concurrent direct friend invite may already have joined the applicant.
      if (!group.members.some(member => member.id === row.applicant_user_id)) {
        if (group.members.length >= group.maxMembers)
          throw new HttpError(409, "群聊最多可有 50 名成员。", { code: "GROUP_MEMBER_LIMIT" });
        await joinGroup(connection, group, row.applicant_user_id, group.members.length + 1);
        recipients = await refreshGroupProjection(connection, groupId);
      }
    }
    const updated = await changeRequestStatus(connection, requestId, status);
    const notification = await createNotification({
      userId: row.applicant_user_id,
      kind: status === 'approved' ? NOTIFICATION_KINDS.GROUP_JOIN_APPROVED : NOTIFICATION_KINDS.GROUP_JOIN_REJECTED,
      targetType: 'group_join_request',
      targetId: requestId,
      payload: { groupTitle: row.group_title },
    }, connection.query);
    return {
      request: managerRequest({ ...row, ...updated }),
      recipients,
      notification,
      managerIds: await listGroupManagerIds(connection.query, groupId),
    };
  });
}

import { activeSessionFilter } from "./auth.js";
import { query } from "./db.js";
import { activeGroupMemberMute } from "./group-member-mute.js";
import { noBlockBetweenSql } from "./social-block-access.js";

export async function loadChatTypingAudience(userId, threadId, { sourceSessionId, clearing = false }) {
  // Authorize the conversation and login sessions in the same PostgreSQL snapshot.
  const rows = await query(`
    WITH request AS (
      SELECT ?::bpchar AS user_id, ?::bpchar AS session_id, ?::boolean AS clearing
    ), source AS (
      SELECT request.*, (
        request.clearing OR EXISTS (
          SELECT 1 FROM auth_sessions s
          JOIN users u ON u.id = s.user_id AND u.status = 'active'
          WHERE s.id = request.session_id AND s.user_id = request.user_id
            AND ${activeSessionFilter}
        )
      ) AS active
      FROM request
    ), sender AS (
      SELECT t.user_id, t.kind, t.peer_user_id, t.group_id, source.clearing,
        COALESCE(NULLIF(BTRIM(p.nickname), ''), u.display_name) AS display_name
      FROM source
      JOIN chat_threads t ON t.user_id = source.user_id AND source.active
      JOIN users u ON u.id = t.user_id AND u.status = 'active'
      LEFT JOIN user_profiles p ON p.user_id = t.user_id
      WHERE t.id = ? AND t.agent_id IS NULL
        AND (source.clearing OR u.presence_mode = 'online')
    ), audience AS (
      SELECT t.id AS thread_id, t.user_id, sender.display_name
      FROM sender
      JOIN chat_threads t ON t.user_id = sender.peer_user_id AND t.peer_user_id = sender.user_id
        AND t.kind = 'direct' AND t.agent_id IS NULL
      JOIN users u ON u.id = t.user_id AND u.status = 'active'
      JOIN social_relationships outgoing ON outgoing.follower_user_id = sender.user_id
        AND outgoing.followed_user_id = t.user_id AND outgoing.relation_type = 'friend'
        AND outgoing.status = 'active'
      JOIN social_relationships incoming ON incoming.follower_user_id = t.user_id
        AND incoming.followed_user_id = sender.user_id AND incoming.relation_type = 'friend'
        AND incoming.status = 'active'
      WHERE sender.kind = 'direct' AND ${noBlockBetweenSql("sender.user_id", "t.user_id")}
      UNION ALL
      SELECT t.id AS thread_id, t.user_id, COALESCE(own.group_nickname, sender.display_name) AS display_name
      FROM sender
      JOIN chat_group_members own ON own.group_id = sender.group_id
        AND own.user_id = sender.user_id AND own.left_at IS NULL
      JOIN chat_group_members peer ON peer.group_id = sender.group_id
        AND peer.user_id <> sender.user_id AND peer.left_at IS NULL
      JOIN users u ON u.id = peer.user_id AND u.status = 'active'
      JOIN chat_threads t ON t.group_id = sender.group_id AND t.user_id = peer.user_id
        AND t.kind = 'group' AND t.agent_id IS NULL
      WHERE sender.kind = 'group'
        AND ${noBlockBetweenSql("sender.user_id", "t.user_id")}
        AND (sender.clearing OR (${activeGroupMemberMute("own.muted_until")}) IS NULL)
    )
    SELECT source.active AS source_active, audience.*,
      ARRAY(SELECT s.id FROM auth_sessions s WHERE s.user_id = audience.user_id
        AND ${activeSessionFilter}) AS session_ids
    FROM source LEFT JOIN audience ON true
  `, [userId, sourceSessionId, clearing, threadId]);

  return {
    sourceActive: rows[0].source_active,
    recipients: rows.filter(row => row.thread_id).map(row => ({
      userId: row.user_id,
      threadId: row.thread_id,
      displayName: row.display_name,
      sessionIds: row.session_ids,
    })),
  };
}

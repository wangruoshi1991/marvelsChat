import { HttpError } from "./http-error.js";

export const activeGroupMemberMute = column =>
  `CASE WHEN ${column} > statement_timestamp() THEN ${column} END`;

export function assertGroupMemberCanSend({ muted_until, management_revision }) {
  if (muted_until) {
    throw new HttpError(403, "你在该群暂时无法发言。", {
      code: "GROUP_MEMBER_MUTED",
      mutedUntil: muted_until.toISOString(),
      groupManagementRevision: Number(management_revision),
    });
  }
}

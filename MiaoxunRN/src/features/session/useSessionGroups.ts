import { useCallback } from 'react';
import type {
  GroupChatDetailsDTO,
  GroupChatLeaveResult,
} from '../../services/api/groupChatApi';
import { applyThreadState } from './sessionMappers';
import type { SessionScope } from './useSessionScope';
import type { SessionThreads } from './useSessionThreads';
import type { SessionBootstrap } from './useSessionBootstrap';

export function useSessionGroups(
  scope: SessionScope,
  chat: SessionThreads,
  bootstrap: SessionBootstrap,
) {
  const {
    token,
    user,
    chatGroupJoinApprovalEnabled,
    tokenRef,
    isCurrentSession,
    sessionVersionRef,
  } = scope;
  const { setSessionThreads } = chat;
  const { bootstrapPromiseRef, refreshBootstrapSnapshot, refreshBootstrap } =
    bootstrap;

  const refreshGroupChat = useCallback(
    async (
      groupId: string,
      receipt?: GroupChatDetailsDTO | GroupChatLeaveResult,
    ) => {
      if (!token || tokenRef.current !== token || !isCurrentSession()) return;

      const details = receipt && 'id' in receipt ? receipt : undefined;
      if (details && details.id !== groupId) return;
      const revision =
        details?.revision ??
        (receipt && 'ok' in receipt
          ? receipt.groupManagementRevision
          : undefined);
      if (revision !== undefined) {
        setSessionThreads(current =>
          current.map(thread => {
            if (thread.groupId !== groupId) return thread;
            return applyThreadState(thread, {
              groupManagementRevision: revision,
              groupMembershipStatus: details ? 'active' : 'left',
              groupMutedUntil: details
                ? details.members.find(member => member.id === user?.id)
                    ?.mutedUntil
                : null,
              groupRole: details?.role ?? null,
              ...(details && { title: details.title }),
              ...(details?.announcementVersion !== undefined &&
                typeof details.announcementUnread === 'boolean' && {
                  groupAnnouncementVersion: details.announcementVersion,
                  groupAnnouncementUnread: details.announcementUnread,
                }),
              status: details
                ? `${details.members.length} 人群聊`
                : '已退出群聊',
            });
          }),
        );
      }

      // An earlier refresh can finish after the receipt. Fetch from a new
      // snapshot to confirm membership after an access error or legacy leave.
      const pending = bootstrapPromiseRef.current;
      if (pending?.token === token)
        await pending.promise.catch(() => undefined);
      if (tokenRef.current === token && isCurrentSession())
        await refreshBootstrap(token, false);
    },
    [
      bootstrapPromiseRef,
      isCurrentSession,
      refreshBootstrap,
      setSessionThreads,
      token,
      tokenRef,
      user?.id,
    ],
  );

  const applyGroupAnnouncementState = useCallback(
    (groupId: string, version: number, unread: boolean) => {
      if (tokenRef.current !== token || !isCurrentSession()) return;
      setSessionThreads(current =>
        current.map(thread =>
          thread.groupId === groupId &&
          thread.groupMembershipStatus === 'active' &&
          (thread.groupAnnouncementVersion !== version ||
            thread.groupAnnouncementUnread !== unread)
            ? applyThreadState(thread, {
                groupAnnouncementVersion: version,
                groupAnnouncementUnread: unread,
              })
            : thread,
        ),
      );
    },
    [isCurrentSession, setSessionThreads, token, tokenRef],
  );

  const loadApprovedGroupThread = useCallback(
    async (threadId: string) => {
      const version = sessionVersionRef.current;
      const isCurrent = () =>
        Boolean(token) &&
        tokenRef.current === token &&
        sessionVersionRef.current === version &&
        isCurrentSession();
      if (!chatGroupJoinApprovalEnabled || !isCurrent()) return null;

      // An in-flight bootstrap may have captured a snapshot before approval.
      const pending = bootstrapPromiseRef.current;
      if (pending?.token === token)
        await pending.promise.catch(() => undefined);
      if (!isCurrent()) return null;
      const currentThreads = await refreshBootstrapSnapshot(token, false);
      if (!isCurrent()) return null;
      return (
        currentThreads?.find(
          thread =>
            thread.id === threadId &&
            thread.kind === 'group' &&
            Boolean(thread.groupId) &&
            !thread.agentId &&
            thread.groupMembershipStatus === 'active',
        ) ?? null
      );
    },
    [
      bootstrapPromiseRef,
      chatGroupJoinApprovalEnabled,
      isCurrentSession,
      refreshBootstrapSnapshot,
      sessionVersionRef,
      token,
      tokenRef,
    ],
  );

  return {
    refreshGroupChat,
    applyGroupAnnouncementState,
    loadApprovedGroupThread,
  };
}

import { useEffect, useRef, useState } from 'react';
import { confirm as confirmDialog } from '../../shared/dialog';
import type { ChatMessageRecallMode, GroupChatRole } from '../../models/api';
import { groupChatApi } from '../../services/api/groupChatApi';
import { MiaoxunApiError } from '../../services/api/http';
import { textFor } from '../../shared/i18n';
import { useCurrentScope } from '../../shared/useCurrentScope';
import type { ChatMessage } from '../session';
import type { Language } from '../../models/language';

const moderationRecallWindowMs = 24 * 60 * 60 * 1000;

const errorCopy = {
  GROUP_MODERATED_RECALL_PERMISSION_REQUIRED: [
    '群权限已变化，无法管理撤回这条消息。',
    'Group permissions changed. You can no longer recall this message.',
  ],
  GROUP_MODERATED_RECALL_EXPIRED: [
    '消息发出超过 24 小时，不能管理撤回。',
    'Moderators can only recall messages within 24 hours.',
  ],
  GROUP_MODERATED_RECALL_UNSUPPORTED: [
    '这条消息不支持管理撤回。',
    'This message cannot be recalled by a moderator.',
  ],
  GROUP_MODERATED_RECALL_UNTRACKED: [
    '这条历史消息不支持管理撤回。',
    'This earlier message cannot be recalled by a moderator.',
  ],
} as const;

export function useGroupModeratedRecall({
  scope,
  groupId,
  token,
  revision,
  actorRole,
  currentUserId,
  language,
  getCurrentMessage,
  onRecall,
  onError,
}: {
  scope: string;
  groupId?: string;
  token?: string;
  revision?: number;
  actorRole?: GroupChatRole | null;
  currentUserId: string;
  language: Language;
  getCurrentMessage: (id: string) => ChatMessage | undefined;
  onRecall: (id: string, mode: ChatMessageRecallMode) => void | Promise<void>;
  onError: (message: string) => void;
}) {
  const isCurrent = useCurrentScope(scope);
  const [roster, setRoster] = useState<{
    scope: string;
    requestedRevision?: number;
    actorRole: GroupChatRole;
    roles: ReadonlyMap<string, GroupChatRole>;
  }>();
  useEffect(() => {
    if (!groupId || !token || actorRole !== 'admin') return;
    let active = true;
    groupChatApi.details(groupId, token).then(
      details => {
        if (
          !active ||
          details.id !== groupId ||
          (revision !== undefined && details.revision < revision)
        )
          return;
        setRoster({
          scope,
          requestedRevision: revision,
          actorRole: details.role,
          roles: new Map(
            details.members.map(member => [member.id, member.role]),
          ),
        });
      },
      () => {
        // The server still enforces target hierarchy if the roster is unavailable.
      },
    );
    return () => {
      active = false;
    };
  }, [actorRole, groupId, revision, scope, token]);

  const currentRoster =
    actorRole === 'admin' &&
    roster?.scope === scope &&
    roster.requestedRevision === revision
      ? roster
      : undefined;
  const activeRole = currentRoster?.actorRole ?? actorRole;
  const inFlight = useRef(new Set<string>());
  const confirmation = useRef<object | null>(null);
  const canModerate = (id: string) => {
    if (
      !groupId ||
      !token ||
      (activeRole !== 'owner' && activeRole !== 'admin')
    )
      return false;
    const message = getCurrentMessage(id);
    const senderId = message?.metadata?.senderUserId;
    if (
      !message ||
      message.senderType !== 'user' ||
      typeof senderId !== 'string' ||
      !senderId ||
      senderId === currentUserId ||
      !message.clientMessageId ||
      message.localStatus ||
      message.deletedAt ||
      message.recalledAt ||
      !message.createdAt ||
      !(Date.now() - Date.parse(message.createdAt) <= moderationRecallWindowMs)
    )
      return false;
    const targetRole = currentRoster?.roles.get(senderId);
    return (
      activeRole === 'owner' ||
      (targetRole !== 'owner' && targetRole !== 'admin')
    );
  };
  const latest = useRef({ canModerate, onError, onRecall });
  latest.current = { canModerate, onError, onRecall };

  const confirm = (message: ChatMessage) => {
    const key = JSON.stringify([scope, message.id]);
    if (
      !isCurrent() ||
      inFlight.current.has(key) ||
      !latest.current.canModerate(message.id)
    )
      return;
    const prompt = {};
    confirmation.current = prompt;
    const dismiss = () => {
      if (confirmation.current === prompt) confirmation.current = null;
    };
    const t = (zh: string, en: string) => textFor(language, zh, en);
    const reportFailure = (error?: unknown) => {
      const copy =
        error instanceof MiaoxunApiError &&
        error.code &&
        Object.prototype.hasOwnProperty.call(errorCopy, error.code)
          ? errorCopy[error.code as keyof typeof errorCopy]
          : undefined;
      latest.current.onError(
        copy
          ? t(copy[0], copy[1])
          : error === undefined
          ? t(
              '群权限或消息状态已变化，请重新打开消息菜单。',
              'Group permissions or the message changed. Open its menu again.',
            )
          : t(
              '管理撤回失败，请重试。',
              'Could not recall the message. Try again.',
            ),
      );
    };
    confirmDialog({
      title: t('管理撤回', 'Moderator recall'),
      message: t(
        '群成员将看到撤回提示。确认撤回这条消息？',
        'Group members will see a recall notice. Recall this message?',
      ),
      destructive: true,
      cancel: {
        text: t('取消', 'Cancel'),
        onPress: dismiss,
      },
      accept: {
        text: t('确认撤回', 'Recall message'),
        onPress: async () => {
          if (confirmation.current !== prompt) return;
          dismiss();
          if (!isCurrent()) return;
          if (!latest.current.canModerate(message.id)) {
            reportFailure();
            return;
          }
          inFlight.current.add(key);
          try {
            await latest.current.onRecall(message.id, 'moderation');
          } catch (error) {
            if (isCurrent()) reportFailure(error);
          } finally {
            inFlight.current.delete(key);
          }
        },
      },
      options: { cancelable: true, onDismiss: dismiss },
    });
  };

  return { canModerate, confirm };
}

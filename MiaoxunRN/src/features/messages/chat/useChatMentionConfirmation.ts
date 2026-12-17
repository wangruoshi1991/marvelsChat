import { useRef } from 'react';
import { confirm } from '../../../shared/dialog';
import { textFor } from '../../../shared/i18n';
import type { ChatScreenProps } from './chatScreenTypes';
import type { ChatSession } from './useChatSession';

export function useChatMentionConfirmation({
  screen,
  session,
}: {
  screen: ChatScreenProps;
  session: ChatSession;
}) {
  const { groupMentionAllEnabled = false, language, onActionError } = screen;
  const { history, composerDraft, hasLeftGroup, mutedUntil, attachments } =
    session;
  const { historyScope } = history;

  const { chatScopeActive } = attachments.scope;
  const { attachmentReviewScope, previewAttachments } = attachments.review;
  const { replyTarget } = attachments.reply;

  const broadcastConfirmation = useRef<object | null>(null);
  const broadcastState = useRef({
    historyScope,
    composerDraft,
    replyTarget,
    attachmentReviewScope,
    previewAttachments,
    available: groupMentionAllEnabled && !hasLeftGroup && !mutedUntil,
  });
  broadcastState.current = {
    historyScope,
    composerDraft,
    replyTarget,
    attachmentReviewScope,
    previewAttachments,
    available: groupMentionAllEnabled && !hasLeftGroup && !mutedUntil,
  };
  const confirmMentionEveryone = (action: () => void) => {
    if (broadcastConfirmation.current) return;
    const snapshot = broadcastState.current;
    if (!snapshot.available) {
      onActionError(
        textFor(
          language,
          '当前无法 @ 全体成员，请调整后再发送。',
          'Mentioning everyone is unavailable. Adjust the message and try again.',
        ),
      );
      return;
    }
    broadcastConfirmation.current = snapshot;
    const cancel = () => {
      if (broadcastConfirmation.current === snapshot)
        broadcastConfirmation.current = null;
    };
    confirm({
      title: textFor(language, '@ 全体成员', 'Mention everyone'),
      message: textFor(
        language,
        '发送后会在妙讯内提醒当前所有其他群成员。',
        'This message will alert all other current members in Miaoxun.',
      ),
      cancel: {
        text: textFor(language, '取消', 'Cancel'),
        onPress: cancel,
      },
      accept: {
        text: textFor(language, '确认发送', 'Send message'),
        onPress: () => {
          if (broadcastConfirmation.current !== snapshot) return;
          cancel();
          const current = broadcastState.current;
          if (
            !chatScopeActive.current ||
            current.historyScope !== snapshot.historyScope
          )
            return;
          if (
            !current.available ||
            current.composerDraft !== snapshot.composerDraft ||
            current.replyTarget !== snapshot.replyTarget ||
            current.attachmentReviewScope !== snapshot.attachmentReviewScope ||
            (snapshot.attachmentReviewScope &&
              current.previewAttachments !== snapshot.previewAttachments)
          ) {
            onActionError(
              textFor(
                language,
                '草稿或群状态已变化，请重新确认发送。',
                'The draft or group changed. Confirm the message again.',
              ),
            );
            return;
          }
          action();
        },
      },
      options: { cancelable: true, onDismiss: cancel },
    });
  };
  return confirmMentionEveryone;
}

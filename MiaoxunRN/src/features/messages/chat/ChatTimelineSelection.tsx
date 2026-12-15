import { ChatDeleteSheet } from '../ChatDeleteSheet';
import { ReportReasonSheet } from '../../profile';
import { reportApi } from '../../../services/api/reportApi';
import { ChatSelectionBar } from '../ChatSelectionControls';
import {
  canSelectDeleteMessage,
  canSelectForwardMessage,
  maxForwardSelection,
  selectableChatMessages,
  selectableForwardTargets,
  selectedForwardMessages,
} from '../chatMessageSelection';
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { textFor } from '../../../shared/i18n';
import type { ThemeColors } from '../../../shared/theme';
import { type ChatMessage, type ChatThread } from '../../session';
import type { Language } from '../../../models/language';
import { ChatForwardRegistration } from '../ChatForwardRegistration';
import { useCurrentScope } from '../../../shared/useCurrentScope';
import { messageApi } from '../../../services/api/messageApi';
import type { useTimelineHistory } from './useChatHistory';

import type { ChatScreenProps } from './chatScreenTypes';

type SelectionOptions = Pick<
  ChatScreenProps,
  | 'token'
  | 'thread'
  | 'language'
  | 'onForwardComplete'
  | 'onBatchDeleteMessages'
  | 'onActionError'
> & {
  history: ReturnType<typeof useTimelineHistory>;
  routeFocused: boolean;
  ordinaryAttachmentTarget: boolean;
};

export function useTimelineSelection({
  token,
  thread,
  language,
  onForwardComplete,
  onBatchDeleteMessages,
  onActionError,
  history,
  routeFocused,
  ordinaryAttachmentTarget,
}: SelectionOptions) {
  const { historyScope } = history;
  const [reportTarget, setReportTarget] = useState<{
    scope: string;
    id: string;
  }>();
  const activeReportTarget =
    routeFocused && reportTarget?.scope === historyScope
      ? reportTarget
      : undefined;
  const isCurrentReport = useCurrentScope(activeReportTarget);
  const [messageSelection, setMessageSelection] = useState<{
    scope: string;
    ids: Set<string>;
  }>();
  const [requestedForwardSelection, setForwardSelection] = useState<{
    scope: string;
    messages: ChatMessage[];
    fromSelection: boolean;
  }>();
  const canSearchHistory =
    Boolean(token) && ordinaryAttachmentTarget && !thread.agentId;
  const forwardSelection =
    requestedForwardSelection?.scope === historyScope &&
    canSearchHistory &&
    onForwardComplete
      ? requestedForwardSelection
      : undefined;
  const isCurrentForwardHistory = useCurrentScope(forwardSelection?.scope);
  useLayoutEffect(() => {
    if (requestedForwardSelection && !forwardSelection)
      setForwardSelection(undefined);
  }, [forwardSelection, requestedForwardSelection]);
  const batchDelete = canSearchHistory ? onBatchDeleteMessages : undefined;
  const [requestedDeleteSelection, setDeleteSelection] = useState<{
    scope: string;
    messages: ChatMessage[];
    batch: boolean;
  }>();
  const deleteScope = routeFocused ? historyScope : undefined;
  const isCurrentDeleteScope = useCurrentScope(deleteScope);
  const deleteSelection =
    requestedDeleteSelection?.scope === deleteScope &&
    (!requestedDeleteSelection?.batch || batchDelete)
      ? requestedDeleteSelection
      : undefined;
  useLayoutEffect(() => {
    if (requestedDeleteSelection && !deleteSelection)
      setDeleteSelection(undefined);
  }, [deleteSelection, requestedDeleteSelection]);
  const deleteButton = useRef<View>(null);
  const selection =
    messageSelection?.scope === historyScope ? messageSelection : undefined;
  const closeSelection = useCallback(() => setMessageSelection(undefined), []);
  const resetSelection = useCallback(() => {
    setMessageSelection(undefined);
    setForwardSelection(undefined);
    setDeleteSelection(undefined);
  }, []);
  const forwardKeys = useRef(new Map<string, string>());
  const sourceCanForward = (source: ChatMessage) =>
    canSearchHistory &&
    source.threadId === thread.id &&
    canSelectForwardMessage(source);
  const forwardingAvailable = canSearchHistory && Boolean(onForwardComplete);
  const canSelectMessage = batchDelete
    ? canSelectDeleteMessage
    : canSelectForwardMessage;
  const selectableMessages = selection
    ? selectableChatMessages(
        history.visibleMessages,
        thread.id,
        canSelectMessage,
      )
    : [];
  const selectableIds = new Set(selectableMessages.map(message => message.id));
  const selectedMessages = selection
    ? selectedForwardMessages(selectableMessages, selection.ids)
    : [];
  const selectedIds = new Set(selectedMessages.map(message => message.id));
  const toggleSelection = (id: string) => {
    if (!selection || !selectableIds.has(id)) return;
    if (!selectedIds.has(id) && selectedIds.size >= maxForwardSelection) {
      onActionError(
        textFor(
          language,
          `最多选择 ${maxForwardSelection} 条消息。`,
          `Select up to ${maxForwardSelection} messages.`,
        ),
      );
      return;
    }
    setMessageSelection(current => {
      if (current?.scope !== historyScope) return current;
      const ids = new Set(
        [...current.ids].filter(key => selectableIds.has(key)),
      );
      if (ids.has(id)) ids.delete(id);
      else if (ids.size < maxForwardSelection) ids.add(id);
      return { scope: historyScope, ids };
    });
  };

  return {
    historyScope,
    selection,
    closeSelection,
    resetSelection,
    canSearchHistory,
    batchDelete,
    selectedIds,
    selectableIds,
    selectedMessages,
    toggleSelection,
    forwardSelection,
    deleteSelection,
    activeReportTarget,
    isCurrentForwardHistory,
    isCurrentDeleteScope,
    isCurrentReport,
    setMessageSelection,
    setForwardSelection,
    setDeleteSelection,
    setReportTarget,
    forwardKeys,
    deleteButton,
    sourceCanForward,
    forwardingAvailable,
  };
}

type SelectionProps = {
  actions: ReturnType<typeof useTimelineSelection>;
  language: Language;
  messagePalette: ThemeColors;
};

export function TimelineSelectionBar({
  actions,
  language,
  messagePalette,
}: SelectionProps) {
  const {
    historyScope,
    selectedMessages,
    forwardingAvailable,
    setForwardSelection,
    batchDelete,
    setDeleteSelection,
    deleteButton,
  } = actions;
  return (
    <ChatSelectionBar
      palette={messagePalette}
      language={language}
      count={selectedMessages.length}
      forwardBlocked={
        !selectedMessages.length ||
        !selectedMessages.every(canSelectForwardMessage)
      }
      onForward={
        forwardingAvailable
          ? () =>
              setForwardSelection({
                scope: historyScope,
                fromSelection: true,
                messages: selectedMessages,
              })
          : undefined
      }
      onDelete={
        batchDelete
          ? () =>
              setDeleteSelection({
                scope: historyScope,
                batch: true,
                messages: selectedMessages,
              })
          : undefined
      }
      deleteButtonRef={deleteButton}
    />
  );
}

type SheetProps = SelectionProps &
  Pick<
    ChatScreenProps,
    | 'token'
    | 'thread'
    | 'onForwardSuccess'
    | 'onForwardComplete'
    | 'onDeleteMessage'
    | 'onActionError'
    | 'onGroupMuteRejection'
  > & {
    chatMergedForwardEnabled: boolean;
    forwardTargets: ChatThread[];
    reduceMotion: boolean;
    chatBackButton: React.RefObject<View | null>;
    isReplyDeleted: (id: string, revision?: number) => boolean;
    isReplyRecalled: (id: string) => boolean;
  };

export function TimelineSelectionSheets({
  actions,
  language,
  messagePalette,
  token,
  thread,
  onForwardSuccess,
  onForwardComplete,
  onDeleteMessage,
  onActionError,
  onGroupMuteRejection,
  chatMergedForwardEnabled,
  forwardTargets,
  reduceMotion,
  chatBackButton,
  isReplyDeleted,
  isReplyRecalled,
}: SheetProps) {
  const {
    historyScope,
    activeReportTarget,
    isCurrentReport,
    setReportTarget,
    deleteSelection,
    isCurrentDeleteScope,
    setDeleteSelection,
    deleteButton,
    setMessageSelection,
    batchDelete,
    forwardSelection,
    setForwardSelection,
    forwardKeys,
    closeSelection,
    isCurrentForwardHistory,
  } = actions;
  return (
    <>
      {token && activeReportTarget ? (
        <ReportReasonSheet
          key={activeReportTarget.id}
          palette={messagePalette}
          language={language}
          onClose={() =>
            setReportTarget(current =>
              current === activeReportTarget ? undefined : current,
            )
          }
          onSubmit={async reason => {
            if (!isCurrentReport()) return;
            const receipt = await reportApi.submit(
              'message',
              activeReportTarget.id,
              reason,
              token,
            );
            if (receipt?.ok !== true)
              throw new Error(
                textFor(
                  language,
                  '未确认举报成功，请重试。',
                  'Report not confirmed. Try again.',
                ),
              );
            if (isCurrentReport())
              onActionError(
                textFor(language, '举报已提交', 'Report submitted'),
              );
          }}
        />
      ) : null}
      {deleteSelection ? (
        <ChatDeleteSheet
          key={historyScope}
          scope={historyScope}
          messages={deleteSelection.messages}
          palette={messagePalette}
          language={language}
          reduceMotion={reduceMotion}
          onClose={() =>
            setDeleteSelection(current =>
              current === deleteSelection ? undefined : current,
            )
          }
          onDismiss={() => {
            if (!isCurrentDeleteScope()) return;
            const target =
              (deleteSelection.batch && deleteButton.current) ||
              chatBackButton.current;
            if (target)
              AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
          }}
          onComplete={deletedIds => {
            if (!deleteSelection.batch) return;
            setMessageSelection(current => {
              if (current?.scope !== historyScope) return current;
              const ids = new Set(current.ids);
              deletedIds.forEach(id => ids.delete(id));
              return ids.size ? { scope: historyScope, ids } : undefined;
            });
          }}
          onDelete={async ids => {
            if (deleteSelection.batch) return batchDelete?.(ids) ?? [];
            await onDeleteMessage(ids[0]);
            return [{ messageId: ids[0], status: 'deleted' }];
          }}
        />
      ) : null}
      {forwardSelection && token && onForwardComplete ? (
        <ChatForwardRegistration
          key={historyScope}
          scope={historyScope}
          messages={forwardSelection.messages}
          sourcesAvailable={forwardSelection.messages.every(
            source =>
              !isReplyDeleted(source.id, source.historyRevision) &&
              !isReplyRecalled(source.id),
          )}
          threads={selectableForwardTargets(forwardTargets, thread.id)}
          requestKeys={forwardKeys.current}
          palette={messagePalette}
          language={language}
          onClose={(didForward, remainingMessageIds) => {
            setForwardSelection(current =>
              current === forwardSelection ? undefined : current,
            );
            if (!didForward || !forwardSelection.fromSelection) return;
            if (remainingMessageIds?.length) {
              setMessageSelection(current =>
                current?.scope === historyScope
                  ? {
                      scope: historyScope,
                      ids: new Set(remainingMessageIds),
                    }
                  : current,
              );
            } else closeSelection();
          }}
          onSuccess={onForwardSuccess}
          onGroupMuteRejection={onGroupMuteRejection}
          onForward={async (source, destination, clientMessageId) => {
            const result = await messageApi.forwardMessage(
              thread.id,
              source.id,
              token,
              destination.id,
              clientMessageId,
            );
            if (isCurrentForwardHistory())
              onForwardComplete(destination, result.messages);
          }}
          onForwardMerged={
            chatMergedForwardEnabled
              ? async (sources, destination, clientMessageId) => {
                  const result = await messageApi.forwardMergedMessages(
                    thread.id,
                    sources.map(message => message.id),
                    token,
                    destination.id,
                    clientMessageId,
                  );
                  if (isCurrentForwardHistory())
                    onForwardComplete(destination, result.messages);
                }
              : undefined
          }
        />
      ) : null}
    </>
  );
}
